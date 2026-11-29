/**
 * Asesor de crédito: agente determinístico que responde CUÁNDO y CÓMO pedir el microcrédito.
 *
 * Núcleo puro, sin I/O. Mismas entradas, misma recomendación. La IA solo redacta el texto
 * (ver ai/service.ts) y únicamente con las cifras de `facts`: nunca decide ni inventa montos.
 *
 * Regla de oro del reto: el asesor propone, la persona confirma en `ConfirmSheet`.
 */
import { CREDIT_RULES, type Eligibility } from "./credit";
import type { Money } from "./types";
import { addDays, fmtShortDate, formatMoney } from "./util";

export const ADVICE_RULES = {
  version: "credit-advice-v1",
  /** Techo duro: la cuota nunca puede pasar de esta parte de la plata libre del mes. */
  maxInstallmentShare: 0.3,
  /**
   * A lo que apuntamos. Un primer crédito constructor vale por las cuotas pagadas a tiempo,
   * no por el monto, así que recomendamos una cuota holgada y dejamos margen para imprevistos.
   */
  targetInstallmentShare: 0.2,
  /** A partir de aquí avisamos que la cuota aprieta, aunque quepa. */
  tightInstallmentShare: 0.25,
  /** Primer crédito: tope sobre el ingreso mensual promedio. */
  maxIncomeMultiple: 1.5,
  /** Plazo preferido: tres meses dan tres pagos a tiempo sin bloquear el ahorro demasiado. */
  preferredInstallments: 3,
  /** Si con el plazo preferido el monto queda muy chico, alargamos a estos. */
  longerInstallments: [4, 6],
  /** Por debajo de esto el crédito no vale la pena (COP: $200.000). */
  minPrincipal: 20_000_000,
  /** Redondeo del monto recomendado, en unidades mínimas (COP: $10.000). */
  roundTo: 1_000_000,
} as const;

export type AdviceState = "no_elegible" | "listo" | "en_curso" | "pagado";

export interface RecommendedCredit {
  principal: Money;
  installments: number;
  installmentAmount: Money;
  fee: Money;
  total: Money;
  /** Parte de la plata libre mensual que se lleva la cuota (0..1). */
  shareOfFreeCash: number;
}

export interface CreditAdvice {
  state: AdviceState;
  title: string;
  /** Texto de plantilla. La IA puede reescribirlo, pero solo con las cifras de `facts`. */
  text: string;
  /** Cifras que el texto puede usar. Fuera de estas, la IA no puede escribir números. */
  facts: Record<string, string | number>;
  /** Avisos de prudencia. Nunca bloquean: informan. */
  cautions: string[];
  maxPrincipal: Money;
  recommended?: RecommendedCredit;
  /** Si aún no es elegible: cuántos aportes faltan y para cuándo los tendría. */
  missing?: number;
  readyDate?: string;
  cta?: { label: string; href: string };
}

export interface CreditAdviceInput {
  eligibility: Eligibility;
  avgMonthlyIncome: Money;
  monthlyFreeCash: Money;
  today: string;
  /** Crédito vigente o ya terminado, si lo hay. */
  credit?: { status: string; paid: number; installments: number; nextDueDate?: string; nextAmount?: Money };
  /** Días entre aportes de la alcancía activa, para estimar cuándo será elegible. */
  contributionEveryDays?: number;
  /** Próxima fecha de aporte programada. */
  nextContributionDate?: string;
  /** Nombres de alcancías cuya racha está en riesgo. */
  goalsAtRisk?: string[];
}

const money = (amount: number, currency: Money["currency"]): Money => ({ amount: Math.round(amount), currency });

/** Monto que cabe con `n` cuotas si apuntamos a que la cuota sea `share` de la plata libre. */
const principalThatFits = (freeCash: Money, n: number, share: number): number =>
  (freeCash.amount * share * n) / (1 + CREDIT_RULES.feePct);

const roundDown = (amount: number) => Math.floor(amount / ADVICE_RULES.roundTo) * ADVICE_RULES.roundTo;

const buildPlan = (principal: number, n: number, currency: Money["currency"], freeCash: Money): RecommendedCredit => {
  const fee = Math.round(principal * CREDIT_RULES.feePct);
  const total = principal + fee;
  const installmentAmount = Math.round(total / n);
  return {
    principal: money(principal, currency),
    installments: n,
    installmentAmount: money(installmentAmount, currency),
    fee: money(fee, currency),
    total: money(total, currency),
    shareOfFreeCash: freeCash.amount > 0 ? Math.round((installmentAmount / freeCash.amount) * 100) / 100 : 1,
  };
};

/**
 * Elige monto y número de cuotas para un PRIMER crédito.
 *
 * Apuntamos a tres cuotas con una cuota holgada (20 % de la plata libre), no al máximo que
 * la persona aguantaría: lo que construye historial son las cuotas pagadas a tiempo. Si con
 * ese plazo el monto queda demasiado chico, alargamos el plazo antes que apretar la cuota.
 * El monto nunca pasa del tope por ingreso, y la cuota nunca pasa del techo del 30 %.
 */
export const recommendCredit = (avgMonthlyIncome: Money, monthlyFreeCash: Money): RecommendedCredit | undefined => {
  const currency = avgMonthlyIncome.currency;
  const maxByIncome = avgMonthlyIncome.amount * ADVICE_RULES.maxIncomeMultiple;
  if (maxByIncome <= 0 || monthlyFreeCash.amount <= 0) return undefined;

  const plans = [ADVICE_RULES.preferredInstallments, ...ADVICE_RULES.longerInstallments].map((n) => ({
    n,
    principal: roundDown(Math.min(maxByIncome, principalThatFits(monthlyFreeCash, n, ADVICE_RULES.targetInstallmentShare))),
  }));

  // El primero que llega al mínimo; si ninguno llega, el que más monto permita.
  const pick =
    plans.find((o) => o.principal >= ADVICE_RULES.minPrincipal) ??
    plans.reduce((a, b) => (b.principal > a.principal ? b : a));
  if (pick.principal <= 0) return undefined;

  return buildPlan(pick.principal, pick.n, currency, monthlyFreeCash);
};

/** Cuándo tendrá los aportes puntuales que le faltan, con su frecuencia actual. */
const estimateReadyDate = (input: CreditAdviceInput): string | undefined => {
  const { eligibility: el, nextContributionDate, contributionEveryDays } = input;
  if (el.missing <= 0 || !nextContributionDate || !contributionEveryDays) return undefined;
  return addDays(nextContributionDate, (el.missing - 1) * contributionEveryDays);
};

/**
 * Consejo de crédito. Devuelve siempre algo: si no es elegible, explica qué falta y para cuándo.
 */
export const creditAdvice = (input: CreditAdviceInput): CreditAdvice => {
  const { eligibility: el, avgMonthlyIncome, monthlyFreeCash, credit } = input;
  const maxPrincipal = money(avgMonthlyIncome.amount * ADVICE_RULES.maxIncomeMultiple, avgMonthlyIncome.currency);
  const cautions: string[] = [];

  // 1. Crédito ya terminado.
  if (credit && credit.status === "pagada") {
    return {
      state: "pagado",
      title: "Terminaste tu crédito",
      text: `Pagaste tus ${credit.installments} cuotas y el ahorro quedó libre. Ese historial es tuyo y lo puedes mostrar a un banco.`,
      facts: { cuotas: credit.installments },
      cautions,
      maxPrincipal,
      cta: { label: "Ver mi pasaporte", href: "/historial" },
    };
  }

  // 2. Crédito en curso: el consejo es cómo terminarlo bien.
  if (credit && credit.status === "activa") {
    const left = credit.installments - credit.paid;
    const whenText = credit.nextDueDate ? ` La próxima vence el ${fmtShortDate(credit.nextDueDate)}.` : "";
    return {
      state: "en_curso",
      title: left === 1 ? "Te falta una cuota" : `Te faltan ${left} cuotas`,
      text:
        `Llevas ${credit.paid} de ${credit.installments} cuotas.${whenText} ` +
        `Cada cuota a tiempo suma a tu historial, y al pagar la última se libera todo tu ahorro.`,
      facts: {
        pagadas: credit.paid,
        total: credit.installments,
        faltan: left,
        ...(credit.nextDueDate ? { vence: fmtShortDate(credit.nextDueDate) } : {}),
        ...(credit.nextAmount ? { cuota: formatMoney(credit.nextAmount) } : {}),
      },
      cautions,
      maxPrincipal,
      cta: { label: "Pagar mi cuota", href: "/credito" },
    };
  }

  // 3. Todavía no es elegible: qué falta y para cuándo.
  if (!el.eligible) {
    const readyDate = estimateReadyDate(input);
    const whenText = readyDate ? ` Si sigues así, lo tendrás cerca del ${fmtShortDate(readyDate)}.` : "";
    const missingText =
      el.missing > 0
        ? `Te ${el.missing === 1 ? "falta 1 aporte puntual" : `faltan ${el.missing} aportes puntuales`} para habilitar tu primer crédito.`
        : el.reason;
    return {
      state: "no_elegible",
      title: "Aún no, pero vas en camino",
      text: `${missingText}${whenText} Llevas ${el.onTime} de ${el.due} aportes a tiempo.`,
      facts: {
        faltan: el.missing,
        a_tiempo: el.onTime,
        programados: el.due,
        ...(readyDate ? { fecha: fmtShortDate(readyDate) } : {}),
      },
      cautions,
      maxPrincipal,
      missing: el.missing,
      readyDate,
      cta: { label: "Ver mis alcancías", href: "/" },
    };
  }

  // 4. Elegible: cuánto y en cuántas cuotas.
  const rec = recommendCredit(avgMonthlyIncome, monthlyFreeCash);
  if (!rec) {
    return {
      state: "listo",
      title: "Ya puedes pedir tu primer crédito",
      text: `Cumpliste ${el.onTime} de ${el.due} aportes a tiempo. Elige un monto con el que te sientas cómoda.`,
      facts: { a_tiempo: el.onTime, programados: el.due },
      cautions,
      maxPrincipal,
      cta: { label: "Pedir crédito", href: "/credito" },
    };
  }

  // Con poca plata libre el crédito que cabe es pequeño: mejor decirlo que dejar que lo descubra.
  if (rec.principal.amount < ADVICE_RULES.minPrincipal)
    cautions.push(
      `Con lo que te queda libre al mes, hoy te conviene un crédito pequeño. Sirve igual para empezar tu historial, y el siguiente podrá ser mayor.`,
    );
  // Defensa por si se ajustan las constantes: la cuota recomendada nunca debería apretar.
  if (rec.shareOfFreeCash >= ADVICE_RULES.tightInstallmentShare)
    cautions.push(
      `La cuota se lleva cerca del ${Math.round(rec.shareOfFreeCash * 100)} % de lo que te queda libre al mes. Si tus ingresos bajan, puede apretar.`,
    );
  for (const name of input.goalsAtRisk ?? [])
    cautions.push(`Tu racha en "${name}" está en riesgo: la cuota del crédito se suma a ese aporte.`);

  return {
    state: "listo",
    title: "Ya puedes pedir tu primer crédito",
    text:
      `Cumpliste ${el.onTime} de ${el.due} aportes a tiempo. Te conviene pedir ${formatMoney(rec.principal)} ` +
      `en ${rec.installments} cuotas de ${formatMoney(rec.installmentAmount)}: cabe en lo que te queda libre cada mes. ` +
      `El monto queda guardado a tu nombre y lo recibes al terminar de pagar.`,
    facts: {
      a_tiempo: el.onTime,
      programados: el.due,
      monto: formatMoney(rec.principal),
      cuotas: rec.installments,
      cuota: formatMoney(rec.installmentAmount),
      tarifa: formatMoney(rec.fee),
      total: formatMoney(rec.total),
      maximo: formatMoney(maxPrincipal),
    },
    cautions,
    maxPrincipal,
    recommended: rec,
    cta: { label: "Pedir crédito", href: "/credito" },
  };
};

/** Cifras que la IA puede usar al reescribir el consejo. Nada fuera de aquí. */
export const adviceNumbers = (a: CreditAdvice): string[] => Object.values(a.facts).map(String);
