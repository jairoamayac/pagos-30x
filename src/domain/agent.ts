/**
 * Agente de rendimiento de una alcancía. Núcleo puro: junta el optimizador (venues.ts), la racha y la
 * tabla de estrategias (incentives.ts) a partir del estado de la alcancía. No mueve plata: el resultado
 * es una propuesta que la persona confirma o descarta.
 */
import type { Bonus, Contribution, Goal, Money, VenueSwitch } from "./types";
import { DEFAULT_MANDATE, evaluateMoves, goalVenue, type MoveEvaluation, type Venue } from "./venues";
import { savingsValue, type SavingsValue } from "./yield";
import { INCENTIVE_RULES, streakOf, strategyPayoffs, ticketsFor, tierFor, type StrategyPayoff } from "./incentives";
import { FREQUENCY_DAYS, savedAmount } from "./goals";
import { addDays, convert, daysBetween } from "./util";

export const AGENT_RULES = { version: "agent-v1", switchWindowDays: 90 } as const;

/** Ciclos del pozo: cada 28 días desde el inicio de la demo. El ciclo k cierra en start + 28·k. */
export const cycleOf = (start: string, date: string): number => Math.max(1, Math.ceil(daysBetween(start, date) / INCENTIVE_RULES.cycleDays));
export const cycleEnd = (start: string, k: number): string => addDays(start, INCENTIVE_RULES.cycleDays * k);

export interface PrizeContext {
  optedIn: boolean;
  /** Premio esperado por ciclo y boletos de la cohorte (de poolCycle). */
  potCop: number;
  cohortTickets: number;
}

/** Valor esperado del sorteo en `cycles` ciclos con un saldo y un nivel de racha. */
export const prizeEv = (balanceCop: number, tierIndex: number, prize: PrizeContext | undefined, cycles: number): Money => {
  if (!prize?.optedIn || cycles <= 0) return { amount: 0, currency: "COP" };
  const mine = ticketsFor(balanceCop, tierIndex);
  const p = mine / (prize.cohortTickets + mine || 1);
  return { amount: Math.floor(p * prize.potCop * cycles), currency: "COP" };
};

export interface AgentInput {
  goal: Goal;
  contributions: Contribution[];
  switches: VenueSwitch[];
  bonuses: Bonus[];
  today: string;
  prize?: PrizeContext;
  /** Bono de grupo que la persona pierde si no aporta este mes (natillera), en la moneda de la alcancía. */
  groupBonus?: Money;
}

export interface AgentView {
  venue?: Venue;
  savings?: SavingsValue;
  streak: number;
  tier: ReturnType<typeof tierFor>;
  evaluation?: MoveEvaluation;
  switchesLast90d: number;
  payoffs?: StrategyPayoff[];
  early: boolean;
  daysLeft: number;
}

export const agentView = (input: AgentInput): AgentView => {
  const { goal, today } = input;
  const mine = input.contributions.filter((c) => c.goalId === goal.id);
  const streak = streakOf(mine);
  const tier = tierFor(streak);
  const daysLeft = Math.max(0, daysBetween(today, goal.dueDate));
  const early = today < goal.dueDate && goal.status !== "cumplida";
  const venue = goalVenue(goal);
  const savings = savingsValue(goal, mine, today, { switches: input.switches, bonuses: input.bonuses });
  const switchesLast90d = input.switches.filter((s) => s.goalId === goal.id && s.date > addDays(today, -AGENT_RULES.switchWindowDays)).length;
  const base = { venue, savings, streak, tier, switchesLast90d, early, daysLeft };
  if (!venue || !savings || goal.lockedByCreditId || goal.status === "retirada") return base;

  const freqDays = FREQUENCY_DAYS[goal.frequency];
  const remaining = Math.max(0, goal.target.amount - savedAmount(goal, mine));
  const periodsLeft = goal.status === "cumplida" ? 0 : Math.min(Math.ceil(remaining / goal.contribution.amount), Math.floor(daysLeft / freqDays));
  const monthlyInflow = goal.status === "activa" && periodsLeft > 0 ? convert({ amount: Math.round((goal.contribution.amount * 30) / freqDays), currency: goal.contribution.currency }, venue.currency) : { amount: 0, currency: venue.currency };

  const evaluation = goal.status === "cumplida"
    ? undefined
    : evaluateMoves({ current: venue, balance: savings.valueInAsset, monthlyInflow, horizonDays: daysLeft, mandate: goal.mandate ?? DEFAULT_MANDATE, switchesLast90d });

  const cycles = Math.floor(daysLeft / INCENTIVE_RULES.cycleDays);
  const valueCop = convert(savings.value, "COP").amount;
  const futureCop = convert({ amount: goal.contribution.amount * periodsLeft, currency: goal.contribution.currency }, "COP").amount;
  const toGoal = (m: Money) => convert(m, goal.target.currency);
  const payoffs = strategyPayoffs({
    value: savings.value,
    principal: savings.principal,
    apy: venue.apy,
    bonusApy: tier.tier.bonusApy,
    contribution: goal.contribution,
    periodsLeft,
    daysLeft,
    // Si sigue, su saldo promedio crece y conserva la racha; si pausa, pierde la racha (nivel 0).
    prizeEvIfContinue: toGoal(prizeEv(valueCop + futureCop / 2, tier.index, input.prize, cycles)),
    prizeEvIfPause: toGoal(prizeEv(valueCop, 0, input.prize, cycles)),
    groupBonus: input.groupBonus,
    early,
  });
  return { ...base, evaluation, payoffs };
};
