import type { Contribution, CreditLine, CreditStatus, Goal, Installment, Money } from "./types";
import { DomainError, isOnTime } from "./goals";
import { addDays, newId } from "./util";

/** Reglas del crédito constructor (versión de la demo; cada país podría tener la suya). */
export const CREDIT_RULES = {
  minOnTimeContributions: 8,
  minOnTimeRatio: 0.85,
  maxInstallments: 6,
  installmentEveryDays: 30,
  /** Tarifa fija de la demo, en porcentaje del principal. */
  feePct: 0.03,
} as const;

export interface Eligibility {
  eligible: boolean;
  onTime: number;
  due: number;
  missing: number; // aportes puntuales que faltan
  reason: string;
}

export const creditEligibility = (contributions: Contribution[], hasActiveCredit: boolean): Eligibility => {
  const due = contributions.length;
  const onTime = contributions.filter((c) => isOnTime(c.expectedDate, c.paidDate)).length;
  const ratio = due ? onTime / due : 0;
  const missing = Math.max(0, CREDIT_RULES.minOnTimeContributions - onTime);
  if (hasActiveCredit) return { eligible: false, onTime, due, missing, reason: "Ya tienes un crédito activo" };
  if (missing > 0)
    return { eligible: false, onTime, due, missing, reason: `Te faltan ${missing} aportes puntuales` };
  if (ratio < CREDIT_RULES.minOnTimeRatio)
    return { eligible: false, onTime, due, missing, reason: "Necesitas al menos 85 % de aportes a tiempo" };
  return { eligible: true, onTime, due, missing: 0, reason: "Listo para tu primer crédito" };
};

const CREDIT_TRANSITIONS: Record<CreditStatus, CreditStatus[]> = {
  activa: ["pagada", "cancelada"],
  pagada: [],
  cancelada: [],
};

export const transitionCredit = (c: CreditLine, to: CreditStatus): CreditLine => {
  if (!CREDIT_TRANSITIONS[c.status].includes(to))
    throw new DomainError(`El crédito no puede pasar de "${c.status}" a "${to}"`);
  return { ...c, status: to };
};

export interface BuilderCreditPlan {
  credit: CreditLine;
  installments: Installment[];
  lockedGoal: Goal;
  installmentAmount: Money;
  totalToPay: Money;
}

/**
 * Crédito constructor: el principal queda bloqueado en una meta a nombre de la persona.
 * Paga cuotas; al terminar se libera el ahorro. Belo no arriesga plata.
 */
export const planBuilderCredit = (
  userId: string,
  principal: Money,
  installments: number,
  now: string,
): BuilderCreditPlan => {
  if (principal.amount <= 0) throw new DomainError("El monto debe ser mayor a cero");
  if (!Number.isInteger(installments) || installments < 1 || installments > CREDIT_RULES.maxInstallments)
    throw new DomainError(`Las cuotas deben estar entre 1 y ${CREDIT_RULES.maxInstallments}`);

  const creditId = newId("cred");
  const total = Math.round(principal.amount * (1 + CREDIT_RULES.feePct));
  const base = Math.floor(total / installments);
  const remainder = total - base * installments;
  const schedule: Installment[] = Array.from({ length: installments }, (_, i) => ({
    id: newId("inst"),
    creditId,
    dueDate: addDays(now, CREDIT_RULES.installmentEveryDays * (i + 1)),
    amount: { amount: base + (i === installments - 1 ? remainder : 0), currency: principal.currency },
  }));
  const lockedGoal: Goal = {
    id: newId("goal"),
    userId,
    name: "Ahorro del crédito constructor",
    target: principal,
    dueDate: schedule[schedule.length - 1].dueDate,
    contribution: { amount: base, currency: principal.currency },
    frequency: "mensual",
    status: "activa",
    createdAt: now,
    lockedByCreditId: creditId,
  };
  return {
    credit: { id: creditId, userId, kind: "constructor", principal, installments, status: "activa", createdAt: now, goalId: lockedGoal.id },
    installments: schedule,
    lockedGoal,
    installmentAmount: { amount: base, currency: principal.currency },
    totalToPay: { amount: total, currency: principal.currency },
  };
};

export const nextUnpaid = (installments: Installment[]): Installment | undefined =>
  [...installments].filter((i) => !i.paidDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

export const payInstallment = (credit: CreditLine, inst: Installment, paidDate: string): Installment => {
  if (credit.status !== "activa") throw new DomainError("El crédito no está activo");
  if (inst.creditId !== credit.id) throw new DomainError("La cuota no pertenece a este crédito");
  if (inst.paidDate) throw new DomainError("Esa cuota ya está pagada");
  return { ...inst, paidDate };
};
