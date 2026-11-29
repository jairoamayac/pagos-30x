import { test } from "node:test";
import assert from "node:assert/strict";
import { ADVICE_RULES, adviceNumbers, creditAdvice, recommendCredit } from "../src/domain/credit-advice";
import { CREDIT_RULES, type Eligibility } from "../src/domain/credit";
import { coachNudges } from "../src/domain/coach";
import { numbersAreAllowed } from "../src/ai/guards";

const cop = (amount: number) => ({ amount, currency: "COP" as const });

const eligible: Eligibility = { eligible: true, onTime: 8, due: 8, missing: 0, reason: "Listo para tu primer crédito" };
const notYet: Eligibility = { eligible: false, onTime: 5, due: 5, missing: 3, reason: "Te faltan 3 aportes puntuales" };

/** María: ingreso ~$3.600.000, le quedan ~$2.300.000 libres al mes. */
const maria = { avgMonthlyIncome: cop(360_129_700), monthlyFreeCash: cop(231_255_300), today: "2027-03-20" };

// --- recomendación de monto y cuotas ----------------------------------------------

test("asesor: la cuota recomendada nunca pasa del 30 % de la plata libre", () => {
  for (const free of [50_000_00, 231_255_300, 900_000_00]) {
    const rec = recommendCredit(maria.avgMonthlyIncome, cop(free));
    if (!rec) continue;
    assert.ok(
      rec.installmentAmount.amount <= free * ADVICE_RULES.maxInstallmentShare + 1,
      `cuota ${rec.installmentAmount.amount} pasa del techo con plata libre ${free}`,
    );
  }
});

test("asesor: nunca recomienda más de 1,5 veces el ingreso mensual", () => {
  const rec = recommendCredit(cop(100_000_00), cop(900_000_00));
  assert.ok(rec);
  assert.ok(rec.principal.amount <= 100_000_00 * ADVICE_RULES.maxIncomeMultiple);
});

test("asesor: con poca plata libre alarga el plazo para que la cuota quepa", () => {
  const holgado = recommendCredit(maria.avgMonthlyIncome, cop(231_255_300));
  const apretado = recommendCredit(maria.avgMonthlyIncome, cop(30_000_00));
  assert.ok(holgado && apretado);
  assert.ok(apretado.installments >= holgado.installments);
});

test("asesor: la tarifa y el total cuadran con las reglas del crédito", () => {
  const rec = recommendCredit(maria.avgMonthlyIncome, maria.monthlyFreeCash);
  assert.ok(rec);
  assert.equal(rec.fee.amount, Math.round(rec.principal.amount * CREDIT_RULES.feePct));
  assert.equal(rec.total.amount, rec.principal.amount + rec.fee.amount);
  assert.equal(rec.installmentAmount.amount, Math.round(rec.total.amount / rec.installments));
});

test("asesor: sin ingreso o sin plata libre no inventa una recomendación", () => {
  assert.equal(recommendCredit(cop(0), cop(100_000_00)), undefined);
  assert.equal(recommendCredit(cop(360_129_700), cop(0)), undefined);
});

test("asesor: es determinístico", () => {
  const a = recommendCredit(maria.avgMonthlyIncome, maria.monthlyFreeCash);
  const b = recommendCredit(maria.avgMonthlyIncome, maria.monthlyFreeCash);
  assert.deepEqual(a, b);
});

// --- estados del consejo -----------------------------------------------------------

test("asesor: si aún no es elegible dice qué falta y para cuándo", () => {
  const a = creditAdvice({
    ...maria,
    eligibility: notYet,
    contributionEveryDays: 7,
    nextContributionDate: "2027-03-27",
  });
  assert.equal(a.state, "no_elegible");
  assert.equal(a.missing, 3);
  // 3 aportes que faltan, semanales, desde el 27 de marzo: el último cae 14 días después.
  assert.equal(a.readyDate, "2027-04-10");
  assert.match(a.text, /faltan 3 aportes/);
  assert.equal(a.recommended, undefined);
});

test("asesor: sin alcancía activa no promete una fecha", () => {
  const a = creditAdvice({ ...maria, eligibility: notYet });
  assert.equal(a.readyDate, undefined);
  assert.doesNotMatch(a.text, /lo tendrás/);
});

test("asesor: elegible recomienda monto, cuotas y el valor de cada cuota", () => {
  const a = creditAdvice({ ...maria, eligibility: eligible });
  assert.equal(a.state, "listo");
  assert.ok(a.recommended);
  assert.ok(a.recommended.principal.amount > 0);
  assert.ok(a.facts.monto && a.facts.cuotas && a.facts.cuota);
});

test("asesor: la cuota que recomienda deja margen, no llega al techo", () => {
  const a = creditAdvice({ ...maria, eligibility: eligible });
  assert.ok(a.recommended);
  assert.ok(
    a.recommended.shareOfFreeCash < ADVICE_RULES.tightInstallmentShare,
    `la cuota recomendada se lleva el ${a.recommended.shareOfFreeCash * 100} % de la plata libre`,
  );
  assert.deepEqual(a.cautions, []);
});

test("asesor: prefiere el plazo corto cuando el monto alcanza", () => {
  const a = creditAdvice({ ...maria, eligibility: eligible });
  assert.equal(a.recommended?.installments, ADVICE_RULES.preferredInstallments);
});

test("asesor: con poca plata libre avisa que el crédito será pequeño", () => {
  const a = creditAdvice({ ...maria, eligibility: eligible, monthlyFreeCash: cop(10_000_00) });
  assert.ok(a.recommended);
  assert.ok(a.cautions.some((c) => /crédito pequeño/.test(c)));
});

test("asesor: con crédito en curso aconseja terminarlo, no pedir otro", () => {
  const a = creditAdvice({
    ...maria,
    eligibility: { eligible: false, onTime: 8, due: 8, missing: 0, reason: "Ya tienes un crédito activo" },
    credit: { status: "activa", paid: 2, installments: 3, nextDueDate: "2027-04-23", nextAmount: cop(17_166_668) },
  });
  assert.equal(a.state, "en_curso");
  assert.match(a.title, /falta una cuota/);
  assert.equal(a.recommended, undefined);
});

test("asesor: con el crédito pagado celebra y manda al pasaporte", () => {
  const a = creditAdvice({
    ...maria,
    eligibility: { eligible: true, onTime: 8, due: 8, missing: 0, reason: "Listo" },
    credit: { status: "pagada", paid: 3, installments: 3 },
  });
  assert.equal(a.state, "pagado");
  assert.equal(a.cta?.href, "/historial");
});

// --- la IA no puede inventar cifras -------------------------------------------------

test("asesor: las cifras del texto están todas permitidas para la IA", () => {
  for (const a of [
    creditAdvice({ ...maria, eligibility: eligible }),
    creditAdvice({ ...maria, eligibility: notYet, contributionEveryDays: 7, nextContributionDate: "2027-03-27" }),
    creditAdvice({ ...maria, eligibility: eligible, credit: { status: "activa", paid: 1, installments: 3, nextDueDate: "2027-04-23" } }),
  ]) {
    assert.ok(numbersAreAllowed(a.text, adviceNumbers(a)), `texto con cifra no permitida: ${a.text}`);
  }
});

test("asesor: un texto con una cifra inventada se rechaza", () => {
  const a = creditAdvice({ ...maria, eligibility: eligible });
  assert.equal(numbersAreAllowed("Te conviene pedir $ 9.999.999 en 3 cuotas.", adviceNumbers(a)), false);
});

// --- integración con el coach -------------------------------------------------------

test("coach: muestra el consejo de crédito cuando ya puede pedirlo", () => {
  const a = creditAdvice({ ...maria, eligibility: eligible });
  const nudges = coachNudges({ goals: [], credit: a });
  const n = nudges.find((x) => x.kind === "credito");
  assert.ok(n);
  assert.equal(n.cta?.href, "/credito");
});

test("coach: no habla del crédito mientras lo está pagando", () => {
  const a = creditAdvice({
    ...maria,
    eligibility: { eligible: false, onTime: 8, due: 8, missing: 0, reason: "Ya tienes un crédito activo" },
    credit: { status: "activa", paid: 1, installments: 3 },
  });
  assert.equal(coachNudges({ goals: [], credit: a }).some((x) => x.kind === "credito"), false);
});
