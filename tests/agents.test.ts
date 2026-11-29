import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contribution, Goal } from "../src/domain/types";
import { DEFAULT_MANDATE, evaluateMoves, venueById } from "../src/domain/venues";
import { savingsValue } from "../src/domain/yield";
import { poolCycle, streakOf, strategyPayoffs, tierFor, ticketsFor, withdrawalTerms } from "../src/domain/incentives";
import { runDraw, verifyDraw } from "../src/domain/draw";
import { NATILLERA_DICIEMBRE as NAT, natilleraView, periodDate } from "../src/domain/natillera";
import { coachNudges, nudgeNumbers } from "../src/domain/coach";
import { addDays } from "../src/domain/util";

const usd = (amount: number) => ({ amount, currency: "USD" as const });
const cop = (amount: number) => ({ amount, currency: "COP" as const });

// --- agente de rendimiento ---------------------------------------------------------

const jairoMove = (over: Partial<Parameters<typeof evaluateMoves>[0]> = {}) =>
  evaluateMoves({
    current: venueById("tron-justlend-usdt"),
    balance: usd(112_500),
    monthlyInflow: usd(16_250),
    horizonDays: 214,
    mandate: DEFAULT_MANDATE,
    switchesLast90d: 0,
    ...over,
  });

test("agente: con los límites predeterminados propone pasar de Tron a Arbitrum (misma moneda, riesgo bajo)", () => {
  const ev = jairoMove();
  assert.equal(ev.best?.venue.id, "arbitrum-aave-usdt");
  assert.ok(ev.best!.net.amount > 0);
  assert.equal(ev.best!.net.amount, ev.best!.gain.amount - ev.best!.cost.amount, "la ganancia es neta del costo de mover");
  assert.ok(ev.candidates.every((c) => c.venue.currency === "USD"), "nunca cambia de moneda");
  assert.ok(ev.candidates.filter((c) => c.venue.risk !== "bajo").every((c) => c.status === "excluida"));
});

test("agente: es determinístico", () => {
  assert.deepEqual(jairoMove(), jairoMove());
});

test("agente: si la persona acepta riesgo medio, la propuesta cambia; si ya movió en 90 días, no propone", () => {
  assert.equal(jairoMove({ mandate: { ...DEFAULT_MANDATE, maxRisk: "medio" } }).best?.venue.id, "base-midas-usdc");
  assert.equal(jairoMove({ switchesLast90d: 1 }).best, undefined);
});

test("agente: no propone mover si la ganancia no cubre el costo", () => {
  const ev = jairoMove({ balance: usd(1_000), monthlyInflow: usd(0), horizonDays: 30 });
  assert.equal(ev.best, undefined);
  assert.ok(ev.candidates.some((c) => c.reason.includes("costo")));
});

// --- valor del ahorro con movimientos y bonos -----------------------------------------

const usdGoal: Goal = {
  id: "goal_u", userId: "u", name: "Fondo", target: usd(1_000_000), dueDate: "2028-01-01",
  contribution: usd(10_000), frequency: "mensual", status: "activa", createdAt: "2026-01-01", savingsAsset: "USDT", venueId: "arbitrum-aave-usdt",
};
const c1: Contribution = { id: "c1", goalId: "goal_u", expectedDate: "2026-02-01", paidDate: "2026-02-01", amount: usd(100_000) };

test("rendimiento: el costo del movimiento se descuenta y la tasa cambia desde esa fecha", () => {
  const sw = { id: "s1", goalId: "goal_u", date: "2026-06-01", fromVenueId: "tron-justlend-usdt", toVenueId: "arbitrum-aave-usdt", cost: usd(150) };
  const moved = savingsValue(usdGoal, [c1], "2027-02-01", { switches: [sw] })!;
  const stayedTron = savingsValue({ ...usdGoal, venueId: "tron-justlend-usdt" }, [c1], "2027-02-01")!;
  assert.equal(moved.costs.amount, 150);
  assert.ok(moved.value.amount > stayedTron.value.amount, "moverse a la mejor opción paga el costo");
  assert.equal(moved.earned.amount, moved.value.amount - moved.principal.amount - moved.bonuses.amount);
});

test("rendimiento: los bonos entran al valor y no cuentan como aporte", () => {
  const b = { id: "b1", goalId: "goal_u", date: "2026-03-01", amount: usd(500), kind: "racha" as const };
  const v = savingsValue(usdGoal, [c1], "2026-03-01", { bonuses: [b] })!;
  assert.equal(v.principal.amount, 100_000);
  assert.equal(v.bonuses.amount, 500);
});

// --- incentivos -------------------------------------------------------------------

const onTime = (date: string): Contribution => ({ id: date, goalId: "g", expectedDate: date, paidDate: date, amount: cop(1) });

test("racha: cuenta aportes seguidos a tiempo desde el más reciente", () => {
  const list = [onTime("2026-01-01"), { ...onTime("2026-01-08"), paidDate: "2026-01-12" }, onTime("2026-01-15"), onTime("2026-01-22")];
  assert.equal(streakOf(list), 2);
  assert.equal(tierFor(3).tier.bonusApy, 0);
  assert.equal(tierFor(8).tier.label, "Racha plata");
  assert.equal(tierFor(7).next?.missing, 1);
  assert.equal(ticketsFor(250_000_00, 3), 4, "2 boletos por $250.000, por 2 con racha oro");
});

test("retiro anticipado: se pierde el rendimiento, nunca el capital", () => {
  const early = withdrawalTerms({ value: cop(1_100_000), principal: cop(1_000_000), early: true });
  assert.deepEqual(early, { returned: cop(1_000_000), forfeited: cop(100_000) });
  const onDue = withdrawalTerms({ value: cop(1_100_000), principal: cop(1_000_000), early: false });
  assert.deepEqual(onDue, { returned: cop(1_100_000), forfeited: cop(0) });
});

test("pozo: lo que entra es exactamente lo que se reparte o se guarda", () => {
  for (const k of [1, 2, 3, 7]) {
    const p = poolCycle(k, { forfeitsCop: 12_345_00 });
    assert.equal(p.prizePot.amount + p.streakBudget.amount, p.inflow.amount);
    assert.ok(p.coverage > 0 && p.coverage <= 1);
    assert.ok(p.reserve.amount >= 0 && p.reserve.amount <= p.streakBudget.amount);
  }
  assert.deepEqual(poolCycle(3), poolCycle(3), "la cohorte simulada es determinística");
});

test("teoría de juegos: seguir ahorrando es la estrategia dominante", () => {
  for (const apy of [0, 0.0226, 0.1424]) {
    for (const early of [true, false]) {
      const rows = strategyPayoffs({
        value: cop(1_050_000), principal: cop(1_000_000), apy, bonusApy: 0.005, contribution: cop(80_000),
        periodsLeft: 10, daysLeft: 70, prizeEvIfContinue: cop(1_500), prizeEvIfPause: cop(1_000), early,
      });
      const [seguir, pausar, retirar] = rows.map((r) => r.total.amount);
      assert.ok(seguir >= pausar && pausar >= retirar, `apy ${apy}, early ${early}`);
      assert.equal(rows.find((r) => r.best)?.strategy, "seguir");
    }
  }
});

// --- sorteo verificable -------------------------------------------------------------

test("sorteo: el resultado se puede verificar y no se puede alterar", () => {
  const entries = [{ id: "b", tickets: 3 }, { id: "a", tickets: 5 }, { id: "c", tickets: 0 }];
  const r = runDraw(4, entries);
  assert.equal(r.totalTickets, 8);
  assert.ok(verifyDraw(r));
  assert.deepEqual(runDraw(4, [...entries].reverse()), r, "el orden de llegada no cambia el resultado");
  assert.equal(r.winnerId, r.winningTicket < 5 ? "a" : "b");
  assert.equal(verifyDraw({ ...r, salt: "0".repeat(64) }), false);
  assert.equal(verifyDraw({ ...r, winningTicket: (r.winningTicket + 1) % 8 }), false);
});

// --- natillera ----------------------------------------------------------------------

const jairoNat = (n: number): Contribution[] =>
  Array.from({ length: n }, (_, m) => {
    const e = periodDate(NAT, m);
    return { id: `n${m}`, goalId: "g", expectedDate: e, paidDate: m === 3 ? addDays(e, 3) : e, amount: cop(20_000_000) };
  });

test("natillera: el 28 de noviembre faltan Luis y la persona (Jairo) para el bono de diciembre", () => {
  const v = natilleraView(NAT, "2026-11-28", jairoNat(11));
  assert.deepEqual(v.pending, ["Luis"]);
  assert.equal(v.userPending, true);
  assert.ok(v.atRiskCop.amount > 0);
  assert.equal(v.months[3].complete, false, "el mes en que Jairo llegó tarde no cuenta");
});

test("natillera: en la fecha, el bono del grupo cuenta solo los meses en que todos cumplieron", () => {
  const before = natilleraView(NAT, "2026-11-28", jairoNat(11));
  const after = natilleraView(NAT, NAT.dueDate, jairoNat(12));
  assert.equal(after.pending.length, 0);
  assert.equal(after.completeMonths, before.completeMonths + 1, "diciembre se completa");
  assert.ok(after.userBonus.amount > before.userBonus.amount);
  assert.equal(after.completeMonths, after.months.filter((m) => m.statuses.every((s) => s.status === "a_tiempo")).length);
});

// --- coach ----------------------------------------------------------------------------

test("coach: avisa al grupo primero y nunca usa cifras fuera de sus datos", () => {
  const nudges = coachNudges({
    goals: [
      {
        goalId: "goal_nat", name: "Natillera de diciembre", status: "activa", streak: 7, tierLabel: "Racha bronce",
        nextTier: { label: "Racha plata", missing: 1, bonusApyPct: "0,5 %" }, progress: 11 / 12, nextDate: "2026-12-12", daysToDue: 17,
        natillera: { pending: ["Luis"], userPending: true, atRisk: cop(1_020_971), completeMonths: 5 },
      },
      {
        goalId: "goal_usd", name: "Fondo en dólares", status: "activa", streak: 4, tierLabel: "Racha bronce", progress: 0.5, daysToDue: 214,
        proposal: { toLabel: "Aave en Arbitrum", deltaApyPct: "2,15 %", net: usd(1_960) },
      },
    ],
    prize: { optedIn: true, tickets: 30, pot: cop(100_000_000), nextDrawDate: "2026-12-26" },
  });
  assert.equal(nudges[0].kind, "grupo");
  assert.equal(nudges[0].title, "Faltan Luis y tú para el bono del grupo");
  assert.deepEqual(nudges.map((n) => n.kind), ["grupo", "propuesta", "subir_nivel", "meta_cerca"]);
  assert.deepEqual(coachNudges({ goals: [] }), []);
  for (const n of nudges) assert.ok(nudgeNumbers(n).length > 0);
});

// --- flujo de Jairo en el servidor (perfil 2 de la demo) ------------------------------

import { MemoryAnchor } from "../src/adapters/memory-anchor";
import { MockBeloAdapter } from "../src/adapters/mock-belo";
import { AiService } from "../src/ai/service";
import { PassportApp } from "../src/server/app";
import { JAIRO_GOAL_IDS, JAIRO_ID } from "../src/adapters/demo-seed";

const jairoApp = () => new PassportApp(new MockBeloAdapter(), new MemoryAnchor(), new AiService());

test("Jairo: el agente propone, la persona confirma y el ahorro cambia de opción", async () => {
  const app = jairoApp();
  const agent = app.agentFor(JAIRO_ID, JAIRO_GOAL_IDS.dolares);
  assert.ok(agent.evaluation?.best, "debe haber una propuesta");
  const to = agent.evaluation!.best!.venue.id;
  const r = app.switchVenue(JAIRO_ID, JAIRO_GOAL_IDS.dolares, to);
  assert.equal(r.goal.venueId, to);
  // Con un movimiento en 90 días y el límite predeterminado (1), ya no propone otro.
  assert.equal(app.agentFor(JAIRO_ID, JAIRO_GOAL_IDS.dolares).evaluation?.best, undefined);
  assert.throws(() => app.switchVenue(JAIRO_ID, JAIRO_GOAL_IDS.dolares, "base-aave-usdc"));
  // María no puede tocar las alcancías de Jairo.
  assert.throws(() => app.agentFor("user_maria", JAIRO_GOAL_IDS.dolares));
});

test("Jairo: +4 semanas cierran la natillera, pagan el bono del grupo y hacen un sorteo verificable", async () => {
  const app = jairoApp();
  const before = await app.grow(JAIRO_ID);
  assert.equal(before.natillera?.userPending, true);
  assert.ok(before.nudges.length > 0 && before.nudges.every((n) => n.source === "plantilla"));
  await app.advance(JAIRO_ID, 28);
  const after = await app.grow(JAIRO_ID);
  assert.equal(after.natillera?.goalStatus, "cumplida");
  assert.ok(after.bonuses.some((b) => b.kind === "grupo" && b.amount.amount > 0));
  assert.equal(after.draws.length, 1);
  assert.equal(after.draws[0].verified, true);
  assert.equal(after.prize.cycle, 2);
});

test("Jairo: recibir la natillera en la fecha devuelve todo; retirar antes deja el rendimiento en el pozo", async () => {
  const app = jairoApp();
  // Antes de la fecha: capital completo, el rendimiento pasa al pozo del ciclo abierto.
  const early = await app.withdrawGoal(JAIRO_ID, JAIRO_GOAL_IDS.dolares);
  assert.equal(early.early, true);
  assert.equal(early.returned.amount >= 0 && early.forfeited.amount >= 0, true);
  assert.equal(app.state.forfeits.length, early.forfeited.amount > 0 ? 1 : 0);
  await assert.rejects(app.withdrawGoal(JAIRO_ID, JAIRO_GOAL_IDS.dolares));
  // En la fecha: la natillera cumplida se recibe sin perder nada.
  await app.advance(JAIRO_ID, 28);
  const nat = await app.withdrawGoal(JAIRO_ID, JAIRO_GOAL_IDS.natillera);
  assert.equal(nat.early, false);
  assert.equal(nat.forfeited.amount, 0);
});

test("María: el guion no cambia con Jairo en la demo y no ve sus alcancías", async () => {
  const app = jairoApp();
  const d = await app.dashboard("user_maria");
  assert.equal(d.goals.length, 0);
  const g = await app.grow("user_maria");
  assert.equal(g.natillera, undefined);
  assert.equal(g.prize.optedIn, false);
});
