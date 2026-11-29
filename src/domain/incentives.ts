/**
 * Incentivos con teoría de juegos. Núcleo puro y determinístico (sin I/O).
 *
 * Diseño: que SEGUIR ahorrando sea siempre la mejor respuesta de la persona, sin que belo ponga plata.
 *  - Pozo de constancia: se llena con el rendimiento que dejan quienes retiran antes de tiempo
 *    (nunca su capital) y con aportes voluntarios. Se reparte 40 % en el sorteo y 60 % en bonos de racha.
 *  - Rachas con tasa mejor: más aportes seguidos a tiempo, más tasa (pagada por el pozo, con tope de cobertura).
 *  - Ahorro con premios: boletos gratis según saldo y racha. Sortear no arriesga el ahorro.
 *  - Natillera: bono de grupo si todos cumplen (juego de aseguramiento; ver natillera.ts).
 *
 * El pozo se dimensiona con una cohorte simulada de ahorradores (semilla fija): datos simulados, nunca reales.
 */
import type { Contribution, Money } from "./types";
import { isOnTime } from "./goals";
import { growthFactor } from "./yield";

export const INCENTIVE_RULES = {
  version: "2026.11-demo",
  cycleDays: 28,
  streakTiers: [
    { min: 0, bonusApy: 0, label: "Sin bono", tickets: 1 },
    { min: 4, bonusApy: 0.0025, label: "Racha bronce", tickets: 1.25 },
    { min: 8, bonusApy: 0.005, label: "Racha plata", tickets: 1.5 },
    { min: 12, bonusApy: 0.01, label: "Racha oro", tickets: 2 },
  ],
  poolSplit: { prize: 0.4, streak: 0.6 },
  /** Al retirar antes de la fecha sin cumplir la meta se pierde el rendimiento y los bonos. El capital, nunca. */
  forfeit: "rendimiento_y_bonos" as const,
  /** Un boleto por cada $100.000 de ahorro (en centavos de peso). */
  ticketUnitCop: 10_000_000,
  groupBonusApy: 0.01,
  cohort: { size: 1200, seed: 7, earlyWithdrawRate: 0.03, donorShare: 0.25, donationOfYield: 0.1, avgApy: 0.12, optInShare: 0.7 },
} as const;

export type StreakTier = (typeof INCENTIVE_RULES.streakTiers)[number];

// --- Rachas ----------------------------------------------------------------------

/** Aportes seguidos a tiempo, contando desde el más reciente. */
export const streakOf = (contributions: Contribution[]): number => {
  const sorted = [...contributions].sort((a, b) => b.expectedDate.localeCompare(a.expectedDate));
  let n = 0;
  for (const c of sorted) {
    if (!isOnTime(c.expectedDate, c.paidDate)) break;
    n++;
  }
  return n;
};

export const tierFor = (streak: number) => {
  const tiers = INCENTIVE_RULES.streakTiers;
  let index = 0;
  for (let i = 0; i < tiers.length; i++) if (streak >= tiers[i].min) index = i;
  const next = tiers[index + 1];
  return { index, tier: tiers[index], next: next ? { tier: next, missing: next.min - streak } : undefined };
};

/** Bono de racha de un ciclo: saldo × tasa extra × días/365 × cobertura del pozo. */
export const streakBonus = (balance: Money, bonusApy: number, coverage: number, days: number = INCENTIVE_RULES.cycleDays): Money => ({
  amount: Math.max(0, Math.floor(balance.amount * bonusApy * (days / 365) * Math.min(1, Math.max(0, coverage)))),
  currency: balance.currency,
});

export const ticketsFor = (balanceCop: number, tierIndex: number): number => {
  if (balanceCop <= 0) return 0;
  const base = Math.max(1, Math.floor(balanceCop / INCENTIVE_RULES.ticketUnitCop));
  return Math.floor(base * INCENTIVE_RULES.streakTiers[tierIndex].tickets);
};

// --- Cohorte simulada y pozo -------------------------------------------------------

const prng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

export interface CohortSaver {
  id: string;
  balanceCop: number; // centavos
  tierIndex: number;
  optedIn: boolean;
  donor: boolean;
}

let cohortCache: CohortSaver[] | undefined;

/** Ahorradores simulados (semilla fija) para dimensionar el pozo. */
export const simulatedCohort = (): CohortSaver[] => {
  if (cohortCache) return cohortCache;
  const c = INCENTIVE_RULES.cohort;
  const rnd = prng(c.seed);
  const list: CohortSaver[] = [];
  for (let i = 0; i < c.size; i++) {
    const balanceCop = Math.round(200_000 * Math.pow(25, rnd())) * 100; // entre $200.000 y $5.000.000
    const r = rnd();
    const tierIndex = r < 0.4 ? 0 : r < 0.7 ? 1 : r < 0.9 ? 2 : 3;
    list.push({ id: `sim-${String(i + 1).padStart(4, "0")}`, balanceCop, tierIndex, optedIn: rnd() < c.optInShare, donor: rnd() < c.donorShare });
  }
  cohortCache = list;
  return list;
};

export interface PoolCycle {
  index: number;
  forfeits: Money;
  donations: Money;
  inflow: Money;
  prizePot: Money;
  streakBudget: Money;
  streakDemand: Money;
  /** Parte de los bonos de racha que el pozo alcanza a pagar (0 a 1). */
  coverage: number;
  /** Lo que sobra queda en el pozo para el ciclo siguiente. */
  reserve: Money;
  cohortTickets: number;
}

const cop = (amount: number): Money => ({ amount: Math.round(amount), currency: "COP" });

/**
 * Cuentas del pozo en un ciclo. La cohorte simulada aporta retiros anticipados y donaciones; `extra`
 * suma lo de las personas reales de la demo. Conservación: premio + bonos pagados + reserva = entradas.
 */
export const poolCycle = (index: number, extra: { forfeitsCop?: number; streakDemandCop?: number } = {}): PoolCycle => {
  const c = INCENTIVE_RULES.cohort;
  const rnd = prng(c.seed * 1000 + index + 1);
  const days = INCENTIVE_RULES.cycleDays;
  let forfeits = extra.forfeitsCop ?? 0;
  let donations = 0;
  let demand = extra.streakDemandCop ?? 0;
  let tickets = 0;
  for (const s of simulatedCohort()) {
    if (rnd() < c.earlyWithdrawRate) forfeits += s.balanceCop * c.avgApy * ((1 + Math.floor(rnd() * 6)) / 12);
    if (s.donor) donations += s.balanceCop * (growthFactor(c.avgApy, days) - 1) * c.donationOfYield;
    demand += s.balanceCop * INCENTIVE_RULES.streakTiers[s.tierIndex].bonusApy * (days / 365);
    if (s.optedIn) tickets += ticketsFor(s.balanceCop, s.tierIndex);
  }
  const inflow = Math.round(forfeits) + Math.round(donations);
  const prizePot = Math.floor(inflow * INCENTIVE_RULES.poolSplit.prize);
  const streakBudget = inflow - prizePot;
  const coverage = demand <= 0 ? 1 : Math.min(1, streakBudget / demand);
  const paid = Math.min(streakBudget, Math.round(demand));
  return {
    index,
    forfeits: cop(forfeits),
    donations: cop(donations),
    inflow: cop(inflow),
    prizePot: cop(prizePot),
    streakBudget: cop(streakBudget),
    streakDemand: cop(demand),
    coverage,
    reserve: cop(streakBudget - paid),
    cohortTickets: tickets,
  };
};

// --- Retiro anticipado -------------------------------------------------------------

/** Qué recibe la persona si retira hoy. El capital siempre vuelve completo. */
export const withdrawalTerms = (input: { value: Money; principal: Money; early: boolean }) => {
  const forfeited = input.early ? Math.max(0, input.value.amount - input.principal.amount) : 0;
  return {
    returned: { amount: input.value.amount - forfeited, currency: input.value.currency },
    forfeited: { amount: forfeited, currency: input.value.currency },
  };
};

// --- Mejor respuesta -------------------------------------------------------------

export type Strategy = "seguir" | "pausar" | "retirar";

export interface StrategyPayoff {
  strategy: Strategy;
  label: string;
  /** Plata total de la persona en la fecha de la meta (alcancía + lo que no aportó). */
  total: Money;
  detail: string;
  best: boolean;
}

export interface PayoffInput {
  value: Money; // valor de hoy de la alcancía
  principal: Money;
  apy: number;
  bonusApy: number; // tasa extra de la racha si sigue
  contribution: Money;
  periodsLeft: number;
  daysLeft: number;
  /** Valor esperado del sorteo en el horizonte si sigue y si pausa. */
  prizeEvIfContinue: Money;
  prizeEvIfPause: Money;
  /** Bono de grupo que se pierde si deja de aportar (natillera). */
  groupBonus?: Money;
  early: boolean;
}

/**
 * Pagos de cada estrategia en la fecha de la meta. Por construcción SEGUIR ≥ PAUSAR ≥ RETIRAR
 * siempre que la tasa no sea negativa: seguir suma rendimiento, racha, premio y bono de grupo;
 * pausar deja la plata quieta sin rendimiento; retirar antes de tiempo además entrega el rendimiento al pozo.
 */
export const strategyPayoffs = (p: PayoffInput): StrategyPayoff[] => {
  const ccy = p.value.currency;
  const days = Math.max(0, p.daysLeft);
  const future = p.contribution.amount * Math.max(0, p.periodsLeft);
  const grownValue = p.value.amount * growthFactor(p.apy, days);
  // Los aportes futuros entran repartidos: en promedio crecen la mitad del horizonte.
  const grownFuture = future * growthFactor(p.apy, days / 2);
  const avgBalance = p.value.amount + future / 2;
  const streak = avgBalance * p.bonusApy * (days / 365);
  const seguir = grownValue + grownFuture + streak + p.prizeEvIfContinue.amount + (p.groupBonus?.amount ?? 0);
  const pausar = grownValue + future + p.prizeEvIfPause.amount;
  const keep = p.early ? p.principal.amount : p.value.amount;
  const retirar = keep + future;
  const rows: Omit<StrategyPayoff, "best">[] = [
    { strategy: "seguir", label: "Seguir ahorrando", total: { amount: Math.round(seguir), currency: ccy }, detail: "Rendimiento, bono de racha y boletos del sorteo" + (p.groupBonus ? ", más el bono de grupo" : "") },
    { strategy: "pausar", label: "Pausar los aportes", total: { amount: Math.round(pausar), currency: ccy }, detail: "Lo que no aportas queda quieto y pierdes tu racha" },
    { strategy: "retirar", label: "Retirar hoy", total: { amount: Math.round(retirar), currency: ccy }, detail: p.early ? "Recuperas tu capital; el rendimiento pasa al pozo" : "Recibes todo lo ahorrado" },
  ];
  const max = Math.max(...rows.map((r) => r.total.amount));
  const bestIdx = rows.findIndex((r) => r.total.amount === max);
  return rows.map((r, i) => ({ ...r, best: i === bestIdx }));
};
