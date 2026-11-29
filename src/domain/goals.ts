import type { Contribution, Frequency, Goal, GoalStatus, Money, SavingsAsset } from "./types";
import { addDays, daysBetween, newId } from "./util";

export const FREQUENCY_DAYS: Record<Frequency, number> = { semanal: 7, quincenal: 15, mensual: 30 };

/** Un aporte es puntual si se pagó a más tardar 1 día después de la fecha esperada. */
export const GRACE_DAYS = 1;

// --- Máquina de estados -----------------------------------------------------

const GOAL_TRANSITIONS: Record<GoalStatus, GoalStatus[]> = {
  activa: ["pausada", "cumplida", "retirada"],
  pausada: ["activa", "retirada"],
  cumplida: ["retirada"],
  retirada: [],
};

export const transitionGoal = (goal: Goal, to: GoalStatus): Goal => {
  if (!GOAL_TRANSITIONS[goal.status].includes(to)) {
    throw new DomainError(`La alcancía no puede pasar de "${goal.status}" a "${to}"`);
  }
  return { ...goal, status: to };
};

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

// --- Creación y cronograma --------------------------------------------------

export interface NewGoalInput {
  userId: string;
  name: string;
  target: Money;
  dueDate: string;
  contribution: Money;
  frequency: Frequency;
  lockedByCreditId?: string;
  savingsAsset?: SavingsAsset;
}

export const createGoal = (input: NewGoalInput, now: string): Goal => {
  if (!input.name.trim()) throw new DomainError("La alcancía necesita un nombre");
  if (input.target.amount <= 0) throw new DomainError("El monto de la alcancía debe ser mayor a cero");
  if (input.contribution.amount <= 0) throw new DomainError("El aporte debe ser mayor a cero");
  if (input.contribution.currency !== input.target.currency)
    throw new DomainError("El aporte y la alcancía deben estar en la misma moneda");
  if (daysBetween(now, input.dueDate) <= 0) throw new DomainError("La fecha de la alcancía debe ser futura");
  return {
    id: newId("goal"),
    status: "activa",
    createdAt: now,
    ...input,
    name: input.name.trim(),
  };
};

/** Próxima fecha esperada de aporte, a partir de la creación y los aportes ya agendados. */
export const nextExpectedDate = (goal: Goal, contributions: Contribution[]): string => {
  const mine = contributions.filter((c) => c.goalId === goal.id);
  return addDays(goal.createdAt, FREQUENCY_DAYS[goal.frequency] * (mine.length + 1));
};

export const isOnTime = (expectedDate: string, paidDate?: string): boolean =>
  !!paidDate && daysBetween(expectedDate, paidDate) <= GRACE_DAYS;

export const savedAmount = (goal: Goal, contributions: Contribution[]): number =>
  contributions
    .filter((c) => c.goalId === goal.id && c.paidDate)
    .reduce((sum, c) => sum + c.amount.amount, 0);

export const progress = (goal: Goal, contributions: Contribution[]): number =>
  Math.min(1, savedAmount(goal, contributions) / goal.target.amount);

// --- Sugerencia de aporte (determinística; la IA solo la explica) ----------

export interface ContributionSuggestion {
  amount: Money;
  periods: number;
  shareOfFreeCash: number; // 0..1
  feasible: boolean;
}

/**
 * Cuánto apartar por período para llegar a la meta a tiempo.
 * `monthlyFreeCash` = ingreso mensual promedio menos gastos fijos.
 * Se considera viable si no supera el 30 % de la plata libre.
 */
export const suggestContribution = (
  target: Money,
  dueDate: string,
  frequency: Frequency,
  monthlyFreeCash: Money,
  now: string,
): ContributionSuggestion => {
  const days = Math.max(1, daysBetween(now, dueDate));
  const periods = Math.max(1, Math.floor(days / FREQUENCY_DAYS[frequency]));
  // Redondeo hacia arriba a múltiplos de 1.000 unidades (o 1 unidad mayor en USD).
  const step = target.currency === "COP" ? 100_000 : 100;
  const raw = Math.ceil(target.amount / periods);
  const amount = Math.ceil(raw / step) * step;
  const perMonth = (amount * 30) / FREQUENCY_DAYS[frequency];
  const share = monthlyFreeCash.amount > 0 ? perMonth / monthlyFreeCash.amount : 1;
  return {
    amount: { amount, currency: target.currency },
    periods,
    shareOfFreeCash: Math.round(share * 100) / 100,
    feasible: share <= 0.3,
  };
};
