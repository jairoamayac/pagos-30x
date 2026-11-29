import type {
  Contribution,
  Country,
  Currency,
  Installment,
  PassportLevel,
  PassportSignals,
  PassportSnapshot,
  Transaction,
} from "./types";
import { isOnTime } from "./goals";
import { convert, daysBetween, monthKey, newId } from "./util";

export const FORMULA_VERSION = "2026.11-v1";
const WINDOW_MONTHS = 6;

/** El movimiento que "devolvió" un ingreso: sale a la misma contraparte en ≤3 días por un monto parecido (±5 %). */
export const findReturnFor = (txs: Transaction[], inc: Transaction): Transaction | undefined =>
  txs.find(
    (out) =>
      out.amount.amount < 0 &&
      out.counterparty === inc.counterparty &&
      out.amount.currency === inc.amount.currency &&
      Math.abs(daysBetween(inc.date, out.date)) <= 3 &&
      Math.abs(Math.abs(out.amount.amount) - inc.amount.amount) <= inc.amount.amount * 0.05,
  );

/**
 * Detecta plata que "da vueltas": entra de una contraparte y sale a la misma
 * en ≤3 días por un monto parecido (±5 %). Esos ingresos no cuentan,
 * salvo que la persona haya ganado una apelación (reviewedByAppeal).
 */
export const findCircularIncome = (txs: Transaction[]): Set<string> => {
  const flagged = new Set<string>();
  for (const inc of txs.filter((t) => t.amount.amount > 0 && !t.reviewedByAppeal)) {
    const match = findReturnFor(txs, inc);
    if (match) {
      flagged.add(inc.id);
      flagged.add(match.id);
    }
  }
  return flagged;
};

const lastMonths = (asOf: string, n: number): string[] => {
  const out: string[] = [];
  const d = new Date(asOf.slice(0, 7) + "-01T00:00:00Z");
  for (let i = 0; i < n; i++) {
    out.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
};

export const computeSignals = (
  txs: Transaction[],
  contributions: Contribution[],
  installments: Installment[],
  homeCurrency: Currency,
  asOf: string,
): PassportSignals => {
  const circular = findCircularIncome(txs);
  const valid = txs.filter((t) => t.date <= asOf);
  const months = lastMonths(asOf, WINDOW_MONTHS);

  const firstDate = valid.map((t) => t.date).sort()[0];
  const monthsOfHistory = firstDate ? Math.max(1, Math.round(daysBetween(firstDate, asOf) / 30)) : 0;

  const incomes = valid.filter(
    (t) => t.category === "ingreso" && !circular.has(t.id) && months.includes(monthKey(t.date)),
  );
  const incomeMonthSet = new Set(incomes.map((t) => monthKey(t.date)));
  const windowMonths = Math.min(WINDOW_MONTHS, Math.max(1, monthsOfHistory));
  const totalIncome = incomes.reduce((s, t) => s + convert(t.amount, homeCurrency).amount, 0);
  const appealed = incomes.filter((t) => t.reviewedByAppeal);

  const recurring = valid.filter(
    (t) => (t.category === "remesa_enviada" || t.category === "arriendo") && months.includes(monthKey(t.date)),
  );

  const dueContribs = contributions.filter((c) => c.expectedDate <= asOf);
  const dueInst = installments.filter((i) => i.dueDate <= asOf || i.paidDate);

  const countries = new Set<Country>();
  for (const t of valid) if (t.counterpartyCountry) countries.add(t.counterpartyCountry);

  return {
    monthsOfHistory,
    incomeMonths: incomeMonthSet.size,
    incomeRegularity: Math.min(1, incomeMonthSet.size / windowMonths),
    avgMonthlyIncome: { amount: Math.round(totalIncome / windowMonths), currency: homeCurrency },
    contributionsDue: dueContribs.length,
    contributionsOnTime: dueContribs.filter((c) => isOnTime(c.expectedDate, c.paidDate)).length,
    installmentsDue: dueInst.length,
    installmentsOnTime: dueInst.filter((i) => isOnTime(i.dueDate, i.paidDate)).length,
    recurringPaymentsMonths: new Set(recurring.map((t) => monthKey(t.date))).size,
    countries: [...countries].sort(),
    flaggedCircularFlows: [...circular].filter((id) => txs.find((t) => t.id === id)!.amount.amount > 0).length,
    appealedIncomeCount: appealed.length,
    appealedIncomeTotal: { amount: appealed.reduce((s, t) => s + convert(t.amount, homeCurrency).amount, 0), currency: homeCurrency },
  };
};

/** Pesos de la fórmula. Públicos a propósito: el banco puede ver cómo se calcula. */
export const WEIGHTS = {
  history: 15, // hasta 12 meses
  incomeRegularity: 25,
  contributions: 25,
  installments: 25,
  recurring: 10, // hasta 6 meses
  circularPenalty: 5, // por flujo sospechoso, máximo 15
} as const;

export const scoreBreakdown = (s: PassportSignals) => {
  const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);
  const parts = {
    history: (Math.min(s.monthsOfHistory, 12) / 12) * WEIGHTS.history,
    incomeRegularity: s.incomeRegularity * WEIGHTS.incomeRegularity,
    contributions: ratio(s.contributionsOnTime, s.contributionsDue) * Math.min(1, s.contributionsDue / 12) * WEIGHTS.contributions,
    installments: ratio(s.installmentsOnTime, s.installmentsDue) * Math.min(1, s.installmentsDue / 6) * WEIGHTS.installments,
    recurring: (Math.min(s.recurringPaymentsMonths, 6) / 6) * WEIGHTS.recurring,
    penalty: -Math.min(15, s.flaggedCircularFlows * WEIGHTS.circularPenalty),
  };
  const total = Math.max(0, Math.min(100, Math.round(Object.values(parts).reduce((a, b) => a + b, 0))));
  return { parts, total };
};

export const levelFor = (score: number): PassportLevel =>
  score >= 80 ? "historial_solido" : score >= 60 ? "listo_credito" : score >= 35 ? "constante" : "empezando";

export const LEVEL_LABEL: Record<PassportLevel, string> = {
  empezando: "Empezando",
  constante: "Constante",
  listo_credito: "Listo para crédito",
  historial_solido: "Historial sólido",
};

export const takeSnapshot = (
  userId: string,
  signals: PassportSignals,
  asOf: string,
): PassportSnapshot => {
  const { total } = scoreBreakdown(signals);
  return { id: newId("snap"), userId, asOf, formulaVersion: FORMULA_VERSION, signals, score: total, level: levelFor(total) };
};
