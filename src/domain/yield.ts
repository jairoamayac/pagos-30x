/**
 * Rendimiento de las alcancías. Núcleo puro y determinístico (sin I/O).
 *
 * La persona elige dónde se guarda su ahorro:
 *  - COLt: pesos digitales. Sin riesgo de tipo de cambio frente a una alcancía en pesos.
 *  - USDC: dólares digitales. Protege de la devaluación, pero su valor en pesos sube y baja con el dólar.
 *
 * Todo es SIMULADO: no hay DeFi ni integración real (fuera de alcance). Las tasas son
 * variables y no están garantizadas; aquí se fijan para que la demo sea reproducible.
 * La plata bloqueada de un crédito constructor NO genera rendimiento: así sigue siendo
 * cierto que belo no arriesga plata (ver credit.ts).
 *
 * El rendimiento NO entra al puntaje: no es un comportamiento de pago.
 */
import type { Contribution, Currency, Goal, Money, SavingsAsset } from "./types";
import { convert, daysBetween } from "./util";

export const YIELD_RULES = {
  version: "2026.11-demo",
  assets: {
    COLt: {
      label: "Pesos digitales",
      ticker: "COLt",
      currency: "COP" as Currency,
      apy: 0.1424,
      source: "Tasa que mostraba la app de belo en Colombia el 28 de noviembre de 2026.",
    },
    USDC: {
      label: "Dólares digitales",
      ticker: "USDC",
      currency: "USD" as Currency,
      apy: 0.06,
      source: "Supuesto de demostración: no vimos una tasa de belo para USDC en Colombia.",
    },
  } satisfies Record<SavingsAsset, { label: string; ticker: string; currency: Currency; apy: number; source: string }>,
} as const;

export const SAVINGS_ASSETS = Object.keys(YIELD_RULES.assets) as SavingsAsset[];

export interface SavingsValue {
  asset: SavingsAsset;
  apy: number;
  /** Lo que la persona aportó, en la moneda de la alcancía. */
  principal: Money;
  /** Valor de hoy en la moneda de la alcancía (aportes + rendimiento). */
  value: Money;
  /** value − principal. Nunca negativo con tasas fijas. */
  earned: Money;
  /** Valor de hoy en la moneda del activo (COP para COLt, USD para USDC). */
  valueInAsset: Money;
}

/** Interés compuesto diario sobre la tasa anual efectiva. */
export const growthFactor = (apy: number, days: number): number =>
  days <= 0 ? 1 : Math.pow(1 + apy, days / 365);

/**
 * Valor de una alcancía hoy. Cada aporte se convierte al activo el día que se hizo
 * (tasas de cambio de demostración) y crece desde esa fecha.
 */
export const savingsValue = (goal: Goal, contributions: Contribution[], today: string): SavingsValue | undefined => {
  const asset = goal.savingsAsset;
  if (!asset) return undefined; // p. ej., la alcancía bloqueada de un crédito constructor
  const rule = YIELD_RULES.assets[asset];
  const paid = contributions.filter((c) => c.goalId === goal.id && c.paidDate);
  let principal = 0;
  let inAsset = 0;
  for (const c of paid) {
    principal += c.amount.amount;
    const units = convert(c.amount, rule.currency).amount;
    inAsset += units * growthFactor(rule.apy, daysBetween(c.paidDate!, today));
  }
  const valueInAsset: Money = { amount: Math.round(inAsset), currency: rule.currency };
  const value = convert(valueInAsset, goal.target.currency);
  // Redondeos de conversión nunca deben mostrar un rendimiento negativo.
  const valueAmount = Math.max(principal, value.amount);
  return {
    asset,
    apy: rule.apy,
    principal: { amount: principal, currency: goal.target.currency },
    value: { amount: valueAmount, currency: goal.target.currency },
    earned: { amount: valueAmount - principal, currency: goal.target.currency },
    valueInAsset,
  };
};
