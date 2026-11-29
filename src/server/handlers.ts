import { z, ZodError } from "zod";
import { DomainError } from "../domain/goals";
import { DEMO_PROFILES, DEMO_USER_ID, getApp, type DemoProfile } from "./container";
import type { SignedStatement } from "../attestation/signing";

/**
 * Manejadores HTTP independientes del framework (Request → Response, estándar web).
 * Los usan las rutas de Next.js en app/api/** y el servidor de pruebas.
 */

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const MAX_BODY = 32_000;

const body = async <T>(req: Request, schema: z.ZodType<T>): Promise<T> => {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new DomainError("Solicitud demasiado grande");
  return schema.parse(text ? JSON.parse(text) : {});
};

/**
 * En la demo la "sesión" es una cookie con el perfil elegido (María o Jairo); sin cookie, María.
 * Solo acepta perfiles conocidos, así que no se puede leer a otra persona cambiando la cookie.
 * En producción: sesión de belo (cookie HttpOnly + Secure firmada por el servidor).
 */
const PROFILE_COOKIE = "demo_profile";
const currentProfile = (req: Request): DemoProfile => {
  const raw = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${PROFILE_COOKIE}=([a-z]+)`))?.[1];
  return raw && raw in DEMO_PROFILES ? (raw as DemoProfile) : "maria";
};
const currentUser = (req: Request) => DEMO_PROFILES[currentProfile(req)] ?? DEMO_USER_ID;

// Límite simple por proceso para emisión y verificación.
const hits = new Map<string, number[]>();
const rateLimit = (key: string, max: number, windowMs = 60_000) => {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new DomainError("Demasiadas solicitudes, intenta en un minuto");
  list.push(now);
  hits.set(key, list);
};

const handle = (fn: (req: Request, params: Record<string, string>) => Promise<unknown>) =>
  async (req: Request, params: Record<string, string> = {}) => {
    try {
      return json(await fn(req, params));
    } catch (e) {
      if (e instanceof ZodError) return json({ error: "Datos inválidos", details: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, 400);
      if (e instanceof DomainError || e instanceof SyntaxError) return json({ error: e.message }, 400);
      console.error(e);
      return json({ error: "Error interno" }, 500);
    }
  };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const frequency = z.enum(["semanal", "quincenal", "mensual"]);
const field = z.enum(["ingresos", "aportes", "cuotas", "pagos_recurrentes", "paises", "comite"]);
const category = z.enum(["ingreso", "remesa_enviada", "arriendo", "servicios", "gasto", "transferencia_propia", "otro"]);
const id = z.string().regex(/^[a-z]+_[a-f0-9]{32}$/);
const venueId = z.string().regex(/^[a-z0-9-]{3,40}$/);

export const handlers = {
  dashboard: handle(async (req) => (await getApp()).dashboard(currentUser(req))),

  suggestGoal: handle(async (req) => {
    const b = await body(req, z.object({ name: z.string().min(1).max(60), targetMajor: z.number().positive().max(1e10), dueDate: isoDate, frequency }));
    return (await getApp()).suggestGoal(currentUser(req), b);
  }),

  createGoal: handle(async (req) => {
    const b = await body(req, z.object({ name: z.string().min(1).max(60), targetMajor: z.number().positive().max(1e10), dueDate: isoDate, frequency, contributionMajor: z.number().positive().max(1e10), savingsAsset: z.enum(["COLt", "USDC"]).default("COLt") }));
    return (await getApp()).createGoal(currentUser(req), b);
  }),

  goalStatus: handle(async (req, p) => {
    const b = await body(req, z.object({ status: z.enum(["activa", "pausada"]) }));
    return (await getApp()).setGoalStatus(currentUser(req), id.parse(p.id), b.status);
  }),

  // --- agente de rendimiento y mecanismos para mantener el ahorro --------------
  grow: handle(async (req) => (await getApp()).grow(currentUser(req))),

  goalAgent: handle(async (req, p) => (await getApp()).agentFor(currentUser(req), id.parse(p.id))),

  /** La persona aprueba los límites del agente. Toda acción con plata igual pasa por confirmación. */
  goalMandate: handle(async (req, p) => {
    const b = await body(req, z.object({
      maxRisk: z.enum(["bajo", "medio", "alto"]),
      minApyDelta: z.number().min(0).max(0.05),
      maxSwitchesPer90d: z.number().int().min(0).max(3),
      confirmed: z.literal(true),
    }));
    const { confirmed: _c, ...mandate } = b;
    return (await getApp()).setMandate(currentUser(req), id.parse(p.id), mandate);
  }),

  /** Mover el ahorro a otra opción: solo con confirmación explícita y dentro de los límites aprobados. */
  goalSwitch: handle(async (req, p) => {
    const b = await body(req, z.object({ toVenueId: venueId, confirmed: z.literal(true) }));
    return (await getApp()).switchVenue(currentUser(req), id.parse(p.id), b.toVenueId);
  }),

  goalWithdraw: handle(async (req, p) => {
    await body(req, z.object({ confirmed: z.literal(true) }));
    return (await getApp()).withdrawGoal(currentUser(req), id.parse(p.id));
  }),

  prizeOptIn: handle(async (req) => {
    const b = await body(req, z.object({ optIn: z.boolean(), confirmed: z.literal(true) }));
    return (await getApp()).setPrizeOptIn(currentUser(req), b.optIn);
  }),

  requestCredit: handle(async (req) => {
    const b = await body(req, z.object({ principalMajor: z.number().positive().max(1e9), installments: z.number().int().min(1).max(6), confirmed: z.literal(true) }));
    return (await getApp()).requestCredit(currentUser(req), b.principalMajor, b.installments);
  }),

  payInstallment: handle(async (req) => {
    await body(req, z.object({ confirmed: z.literal(true) }));
    return (await getApp()).payNext(currentUser(req));
  }),

  issueStatement: handle(async (req) => {
    const user = currentUser(req);
    rateLimit(`issue:${user}`, 10);
    const b = await body(req, z.object({
      fields: z.array(field).min(1).max(6),
      validDays: z.number().int().min(1).max(90),
      audience: z.object({ bankCountry: z.enum(["CO", "PE", "AR", "BR", "BO", "CL"]), language: z.enum(["es", "pt", "en"]) }).optional(),
      consent: z.literal(true),
    }));
    return (await getApp()).issue(user, b.fields, b.validDays, b.audience);
  }),

  /** Comité de IA: opinión sobre el pasaporte actual. Limitado porque llama al modelo tres veces. */
  committee: handle(async (req) => {
    const user = currentUser(req);
    rateLimit(`committee:${user}`, 10);
    await body(req, z.object({}));
    return (await getApp()).reviewCredit(user);
  }),

  appeal: handle(async (req) => {
    const user = currentUser(req);
    rateLimit(`appeal:${user}`, 10);
    const b = await body(req, z.object({ txId: z.string().min(1).max(80), proposedCategory: category, claim: z.string().min(5).max(400), evidence: z.string().max(400).default("") }));
    return (await getApp()).appeal(user, { ...b, evidence: b.evidence ?? "" });
  }),

  resolveAppeal: handle(async (req, p) => {
    const b = await body(req, z.object({ accept: z.boolean(), confirmed: z.literal(true) }));
    return (await getApp()).resolveAppeal(currentUser(req), id.parse(p.id), b.accept);
  }),

  revokeStatement: handle(async (req, p) => (await getApp()).revoke(currentUser(req), id.parse(p.id))),

  /** Público: lo consulta el banco con el enlace del QR. */
  getStatement: handle(async (req, p) => {
    rateLimit(`get:${req.headers.get("x-forwarded-for") ?? "local"}`, 60);
    return (await getApp()).getSigned(id.parse(p.id));
  }),

  /** Público: verifica un extracto (el original o uno que alguien modificó). */
  verify: handle(async (req) => {
    rateLimit(`verify:${req.headers.get("x-forwarded-for") ?? "local"}`, 60);
    const doc = await body(req, z.object({
      statement: z.record(z.string(), z.unknown()),
      salt: z.string().regex(/^[a-f0-9]{32}$/),
      digest: z.string().regex(/^[a-f0-9]{64}$/),
      signature: z.string().max(200),
      keyId: z.string().max(40),
    }));
    return (await getApp()).verify(doc as unknown as SignedStatement);
  }),

  issuerKeys: handle(async () => ({ issuer: "belo (prototipo)", keys: (await getApp()).issuerKeys() })),

  // --- solo demo -----------------------------------------------------------
  advance: handle(async (req) => {
    const b = await body(req, z.object({ days: z.number().int().min(1).max(120) }));
    return (await getApp()).advance(currentUser(req), b.days);
  }),

  /** Cambia el perfil de la demo (María o Jairo). Solo guarda cuál se está viendo, nunca datos. */
  profile: async (req: Request) => {
    try {
      const b = await body(req, z.object({ profile: z.enum(Object.keys(DEMO_PROFILES) as [DemoProfile, ...DemoProfile[]]) }));
      const res = json({ profile: b.profile, userId: DEMO_PROFILES[b.profile] });
      res.headers.append("set-cookie", `${PROFILE_COOKIE}=${b.profile}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
      return res;
    } catch (e) {
      return json({ error: e instanceof ZodError ? "Perfil inválido" : "Solicitud inválida" }, 400);
    }
  },

  currentProfile: handle(async (req) => ({ profile: currentProfile(req), userId: currentUser(req) })),

  reset: handle(async () => {
    (await getApp()).reset();
    return { ok: true };
  }),
};
