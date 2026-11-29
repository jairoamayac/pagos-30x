/**
 * Catálogo de opciones de ahorro en varias redes y optimizador del agente de rendimiento.
 * Núcleo puro y determinístico (sin I/O).
 *
 * Las tasas son REALES y públicas, con fuente y fecha (DeFiLlama, 29 nov 2026), o supuestos de
 * demostración marcados como tales. El movimiento entre redes es SIMULADO: no hay DeFi real.
 *
 * Reglas del agente (no negociables):
 *  - Nunca cambia la moneda del ahorro (pesos siguen en pesos, dólares en dólares).
 *  - Solo propone dentro de los límites que la persona aprobó (Mandate).
 *  - Cada movimiento termina en una confirmación de la persona. Nada se mueve solo.
 *  - Compara ganancia NETA: rendimiento extra en el horizonte menos el costo de mover.
 */
import type { Currency, Mandate, Money, RiskTier, SavingsAsset } from "./types";
import { convert } from "./util";

export type Network = "belo" | "base" | "arbitrum" | "polygon" | "stellar" | "tron" | "ethereum";

export interface Venue {
  id: string;
  asset: SavingsAsset;
  currency: Currency;
  network: Network;
  /** Proveedor, para el detalle técnico. */
  provider: string;
  /** Lo que ve la persona. */
  label: string;
  apy: number;
  risk: RiskTier;
  source: string;
  sourceUrl?: string;
  asOf: string;
  /** Solo referencia: aparece en el catálogo, el agente no la propone. */
  refOnly?: boolean;
  /** País donde aplica la opción en moneda local. */
  country?: "CO" | "AR" | "BR" | "CL" | "PE";
}

export const RATES_AS_OF = "2026-11-29";
const LLAMA = (pool: string) => `https://defillama.com/yields/pool/${pool}`;
const SRC_LLAMA = "DeFiLlama, tasa anual del 29 nov 2026";

export const NETWORK_LABEL: Record<Network, string> = {
  belo: "belo",
  base: "Base",
  arbitrum: "Arbitrum",
  polygon: "Polygon",
  stellar: "Stellar",
  tron: "Tron",
  ethereum: "Ethereum",
};

export const VENUES: Venue[] = [
  // --- Pesos colombianos ---------------------------------------------------
  { id: "belo-colt", asset: "COLt", currency: "COP", network: "belo", provider: "belo", label: "Pesos digitales en belo", apy: 0.1424, risk: "bajo", country: "CO",
    source: "Tasa que mostraba la app de belo en Colombia el 28 nov 2026", asOf: "2026-11-28" },
  // --- Dólares digitales (USDC y USDT) ------------------------------------
  { id: "base-aave-usdc", asset: "USDC", currency: "USD", network: "base", provider: "Aave v3", label: "Dólares digitales USDC · Aave en Base", apy: 0.0422, risk: "bajo",
    source: SRC_LLAMA, sourceUrl: LLAMA("7e0661bf-8cf3-45e6-9424-31916d4c7b84"), asOf: RATES_AS_OF },
  { id: "base-fluid-usdc", asset: "USDC", currency: "USD", network: "base", provider: "Fluid", label: "Dólares digitales USDC · Fluid en Base", apy: 0.043, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("7372edda-f07f-4598-83e5-4edec48c4039"), asOf: RATES_AS_OF },
  { id: "base-centrifuge-usdc", asset: "USDC", currency: "USD", network: "base", provider: "Centrifuge (bonos reales)", label: "Dólares digitales USDC · Centrifuge en Base", apy: 0.0558, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("82469f6f-951d-4578-b47e-fb4df326f059"), asOf: RATES_AS_OF },
  { id: "base-midas-usdc", asset: "USDC", currency: "USD", network: "base", provider: "Midas (activos reales)", label: "Dólares digitales USDC · Midas en Base", apy: 0.0654, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("70267deb-6203-537d-b013-c861e063419c"), asOf: RATES_AS_OF },
  { id: "base-veranta-usdc", asset: "USDC", currency: "USD", network: "base", provider: "Veranta", label: "Dólares digitales USDC · Veranta en Base", apy: 0.1656, risk: "alto",
    source: SRC_LLAMA, sourceUrl: LLAMA("ae3397ed-1f0f-4aa4-ab62-44413ea8cd9e"), asOf: RATES_AS_OF },
  { id: "arbitrum-aave-usdc", asset: "USDC", currency: "USD", network: "arbitrum", provider: "Aave v3", label: "Dólares digitales USDC · Aave en Arbitrum", apy: 0.0411, risk: "bajo",
    source: SRC_LLAMA, sourceUrl: LLAMA("d9fa8e14-0447-4207-9ae8-7810199dfa1f"), asOf: RATES_AS_OF },
  { id: "arbitrum-fluid-usdc", asset: "USDC", currency: "USD", network: "arbitrum", provider: "Fluid", label: "Dólares digitales USDC · Fluid en Arbitrum", apy: 0.0501, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("4c45cc9e-e1a4-43c9-8a3d-687d96abb07c"), asOf: RATES_AS_OF },
  { id: "arbitrum-aave-usdt", asset: "USDT", currency: "USD", network: "arbitrum", provider: "Aave v3 (USDT0)", label: "Dólares digitales USDT · Aave en Arbitrum", apy: 0.0441, risk: "bajo",
    source: SRC_LLAMA, sourceUrl: LLAMA("3a6cc030-738d-4e19-8a40-e63e9c4d5a6f"), asOf: RATES_AS_OF },
  { id: "arbitrum-fluid-usdt", asset: "USDT", currency: "USD", network: "arbitrum", provider: "Fluid (USDT0)", label: "Dólares digitales USDT · Fluid en Arbitrum", apy: 0.0496, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("9f9b14d8-4eaa-4718-85e9-43ca843f6dc6"), asOf: RATES_AS_OF },
  { id: "polygon-aave-usdc", asset: "USDC", currency: "USD", network: "polygon", provider: "Aave v3", label: "Dólares digitales USDC · Aave en Polygon", apy: 0.0317, risk: "bajo",
    source: SRC_LLAMA, sourceUrl: LLAMA("1b8b4cdb-0728-42a8-bf13-2c8fea7427ee"), asOf: RATES_AS_OF },
  { id: "polygon-aave-usdt", asset: "USDT", currency: "USD", network: "polygon", provider: "Aave v3 (USDT0)", label: "Dólares digitales USDT · Aave en Polygon", apy: 0.0427, risk: "bajo",
    source: SRC_LLAMA, sourceUrl: LLAMA("7e7821a2-3d20-4ae7-9c3d-04cd57904555"), asOf: RATES_AS_OF },
  { id: "stellar-blend-usdc", asset: "USDC", currency: "USD", network: "stellar", provider: "Blend v2", label: "Dólares digitales USDC · Blend en Stellar", apy: 0.0631, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("ecf788e3-d2ef-4fdd-9ece-8a2d96226ddf"), asOf: RATES_AS_OF },
  { id: "tron-justlend-usdt", asset: "USDT", currency: "USD", network: "tron", provider: "JustLend", label: "Dólares digitales USDT · JustLend en Tron", apy: 0.0226, risk: "medio",
    source: SRC_LLAMA, sourceUrl: LLAMA("dac406f6-5600-437e-849d-f03daa383864"), asOf: RATES_AS_OF },
  // --- Monedas locales de la región ------------------------------------------
  { id: "belo-argt", asset: "ARGt", currency: "ARS", network: "belo", provider: "belo", label: "Pesos argentinos digitales en belo", apy: 0.28, risk: "bajo", country: "AR",
    source: "Rendimiento en pesos argentinos que mencionó el CEO de belo en la transmisión en vivo del reto (supuesto de demostración)", asOf: RATES_AS_OF },
  { id: "eth-kpk-wars", asset: "ARGt", currency: "ARS", network: "ethereum", provider: "kpk (wARS)", label: "Pesos argentinos digitales · bóveda wARS", apy: 0.247, risk: "medio", country: "AR", refOnly: true,
    source: "Bóveda wARS en Ethereum, referencia de mercado consultada el 29 nov 2026", asOf: RATES_AS_OF },
  { id: "belo-brat", asset: "BRAt", currency: "BRL", network: "belo", provider: "belo", label: "Reales digitales en belo", apy: 0.1306, risk: "bajo", country: "BR",
    source: "Supuesto de demostración: 95 % del CDI con la Selic en 13,75 %", asOf: RATES_AS_OF },
  { id: "eth-kpk-wbrl", asset: "BRAt", currency: "BRL", network: "ethereum", provider: "kpk (wBRL)", label: "Reales digitales · bóveda wBRL", apy: 0.095, risk: "medio", country: "BR", refOnly: true,
    source: "Bóveda wBRL en Ethereum, referencia de mercado consultada el 29 nov 2026", asOf: RATES_AS_OF },
  { id: "belo-chlt", asset: "CHLt", currency: "CLP", network: "belo", provider: "belo", label: "Pesos chilenos digitales en belo", apy: 0.04, risk: "bajo", country: "CL",
    source: "Supuesto de demostración, cerca de la tasa de política monetaria de Chile (4,5 %)", asOf: RATES_AS_OF },
  { id: "belo-pert", asset: "PERt", currency: "PEN", network: "belo", provider: "belo", label: "Soles digitales en belo", apy: 0.04, risk: "bajo", country: "PE",
    source: "Supuesto de demostración, cerca de la tasa de referencia del BCRP (4,25 % a 5 %)", asOf: RATES_AS_OF },
];

/** Dónde queda el ahorro de cada activo si la persona no elige otra opción. */
export const DEFAULT_VENUE: Record<SavingsAsset, string> = {
  COLt: "belo-colt",
  USDC: "base-aave-usdc",
  USDT: "tron-justlend-usdt",
  ARGt: "belo-argt",
  BRAt: "belo-brat",
  CHLt: "belo-chlt",
  PERt: "belo-pert",
};

export const venueById = (id: string): Venue => {
  const v = VENUES.find((x) => x.id === id);
  if (!v) throw new Error(`Opción desconocida: ${id}`);
  return v;
};

export const goalVenue = (g: { venueId?: string; savingsAsset?: SavingsAsset }): Venue | undefined =>
  g.venueId ? venueById(g.venueId) : g.savingsAsset ? venueById(DEFAULT_VENUE[g.savingsAsset]) : undefined;

// --- Costos de mover (simulados, en centavos de dólar) --------------------------

const EVM_L2: Network[] = ["base", "arbitrum", "polygon"];

/**
 * Costo de mover el ahorro entre opciones. Supuestos de demostración:
 * misma red 5 ¢; entre Base, Arbitrum, Polygon y Stellar (puente de USDC) 50 ¢;
 * hacia o desde Tron 1,50 USD; hacia o desde Ethereum 3 USD.
 */
export const switchCostUsdCents = (from: Network, to: Network): number => {
  if (from === to) return 5;
  if (from === "ethereum" || to === "ethereum") return 300;
  if (from === "tron" || to === "tron") return 150;
  if ([...EVM_L2, "stellar", "belo"].includes(from) && [...EVM_L2, "stellar", "belo"].includes(to)) return 50;
  return 150;
};

export const switchCost = (from: Venue, to: Venue): Money =>
  convert({ amount: switchCostUsdCents(from.network, to.network), currency: "USD" }, from.currency);

// --- Límites del agente ---------------------------------------------------------

export const RISK_ORDER: Record<RiskTier, number> = { bajo: 0, medio: 1, alto: 2 };

export const DEFAULT_MANDATE: Mandate = { maxRisk: "bajo", minApyDelta: 0.005, maxSwitchesPer90d: 1 };

// --- Optimizador -----------------------------------------------------------------

export interface MoveCandidate {
  venue: Venue;
  deltaApy: number;
  /** Rendimiento extra esperado en el horizonte, en la moneda del activo. */
  gain: Money;
  cost: Money;
  net: Money;
  status: "mejor" | "elegible" | "excluida";
  reason: string;
}

export interface MoveEvaluation {
  current: Venue;
  horizonDays: number;
  /** Saldo promedio esperado en el horizonte (incluye los aportes futuros). */
  avgBalance: Money;
  mandate: Mandate;
  candidates: MoveCandidate[];
  best?: MoveCandidate;
}

export interface MoveInput {
  current: Venue;
  /** Saldo de hoy en la moneda del activo. */
  balance: Money;
  /** Aportes esperados por mes, en la moneda del activo. */
  monthlyInflow: Money;
  horizonDays: number;
  mandate: Mandate;
  switchesLast90d: number;
}

const pp = (x: number) => (x * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 });

/**
 * Evalúa todas las opciones de la misma moneda y elige la de mayor ganancia neta dentro de los límites.
 * Determinístico: mismo estado, misma respuesta. Empates: menor riesgo y luego id.
 */
export const evaluateMoves = (input: MoveInput): MoveEvaluation => {
  const { current, mandate } = input;
  const horizonDays = Math.max(30, Math.min(365, Math.round(input.horizonDays)));
  const months = horizonDays / 30;
  const avg = input.balance.amount + (input.monthlyInflow.amount * months) / 2;
  const avgBalance: Money = { amount: Math.round(avg), currency: current.currency };
  const growth = (apy: number) => Math.pow(1 + apy, horizonDays / 365) - 1;

  const candidates: MoveCandidate[] = VENUES.filter((v) => v.currency === current.currency && v.id !== current.id && !v.refOnly).map((venue) => {
    const deltaApy = venue.apy - current.apy;
    const gain = Math.round(avg * (growth(venue.apy) - growth(current.apy)));
    const cost = switchCost(current, venue);
    const net = gain - cost.amount;
    let reason = "";
    if (RISK_ORDER[venue.risk] > RISK_ORDER[mandate.maxRisk]) reason = `Riesgo ${venue.risk}: fuera de tus límites`;
    else if (deltaApy < mandate.minApyDelta) reason = deltaApy <= 0 ? "Rinde menos que tu opción actual" : `Mejora menor a ${pp(mandate.minApyDelta)} puntos`;
    else if (net <= 0) reason = "La ganancia no cubre el costo de mover";
    else if (input.switchesLast90d >= mandate.maxSwitchesPer90d) reason = "Ya usaste los movimientos permitidos en 90 días";
    return {
      venue,
      deltaApy,
      gain: { amount: gain, currency: current.currency },
      cost,
      net: { amount: net, currency: current.currency },
      status: reason ? ("excluida" as const) : ("elegible" as const),
      reason: reason || `Ganas ${pp(deltaApy)} puntos más al año, neto del costo`,
    };
  });

  candidates.sort((a, b) => b.net.amount - a.net.amount || RISK_ORDER[a.venue.risk] - RISK_ORDER[b.venue.risk] || a.venue.id.localeCompare(b.venue.id));
  const bestIdx = candidates.findIndex((c) => c.status === "elegible");
  if (bestIdx >= 0) candidates[bestIdx] = { ...candidates[bestIdx], status: "mejor" };
  return { current, horizonDays, avgBalance, mandate, candidates, best: bestIdx >= 0 ? candidates[bestIdx] : undefined };
};

/** Opciones agrupadas por moneda, de mayor a menor tasa, para el catálogo. */
export const catalogByCurrency = () => {
  const order: Currency[] = ["COP", "USD", "ARS", "BRL", "CLP", "PEN"];
  return order.map((currency) => ({
    currency,
    venues: VENUES.filter((v) => v.currency === currency).sort((a, b) => b.apy - a.apy || a.id.localeCompare(b.id)),
  }));
};
