import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalize } from "../src/attestation/canonical";
import { MemoryAnchor } from "../src/adapters/memory-anchor";
import { MockBeloAdapter } from "../src/adapters/mock-belo";
import { AiService, numbersAreAllowed } from "../src/ai/service";
import { PassportApp } from "../src/server/app";
import { findCircularIncome } from "../src/domain/passport";
import { createGoal, suggestContribution, transitionGoal } from "../src/domain/goals";
import { planBuilderCredit } from "../src/domain/credit";
import type { SignedStatement } from "../src/attestation/signing";
import type { LlmClient } from "../src/ai/llm";

const U = "user_maria";
const newApp = (llm?: LlmClient) => new PassportApp(new MockBeloAdapter(), new MemoryAnchor(), new AiService(llm));

test("canonicalize ordena llaves y es estable", () => {
  assert.equal(canonicalize({ b: 1, a: { d: [2, 1], c: "x" } }), '{"a":{"c":"x","d":[2,1]},"b":1}');
  assert.equal(canonicalize({ a: 1, z: undefined }), '{"a":1}');
});

test("detecta plata que da vueltas", async () => {
  const txs = await new MockBeloAdapter().listTransactions(U, "2026-11-28");
  const flagged = findCircularIncome(txs);
  assert.equal(flagged.size, 2);
});

test("máquina de estados de metas rechaza transiciones inválidas", () => {
  const g = createGoal({ userId: U, name: "Portátil", target: { amount: 200_000_000, currency: "COP" }, dueDate: "2027-06-01", contribution: { amount: 10_000_000, currency: "COP" }, frequency: "semanal" }, "2026-11-28");
  const done = transitionGoal(g, "cumplida");
  assert.throws(() => transitionGoal(done, "activa"));
});

test("sugerencia de aporte y crédito constructor cuadran", () => {
  const s = suggestContribution({ amount: 200_000_000, currency: "COP" }, "2027-06-01", "semanal", { amount: 150_000_000, currency: "COP" }, "2026-11-28");
  assert.ok(s.amount.amount * s.periods >= 200_000_000);
  const p = planBuilderCredit(U, { amount: 50_000_000, currency: "COP" }, 3, "2026-11-28");
  assert.equal(p.installments.reduce((a, i) => a + i.amount.amount, 0), p.totalToPay.amount);
  assert.equal(p.lockedGoal.lockedByCreditId, p.credit.id);
});

test("flujo completo: meta → aportes → crédito → cuotas → extracto auténtico", async () => {
  const app = newApp();
  const d0 = await app.dashboard(U);
  assert.equal(d0.eligibility.eligible, false);
  assert.ok(d0.snapshot.signals.flaggedCircularFlows >= 1, "debe marcar el ingreso circular");

  await app.createGoal(U, { name: "Portátil", targetMajor: 2_000_000, dueDate: "2027-06-01", frequency: "semanal", contributionMajor: 80_000 });
  await app.advance(U, 56); // 8 semanas
  const d1 = await app.dashboard(U);
  assert.equal(d1.eligibility.onTime, 8);
  assert.equal(d1.eligibility.eligible, true);
  // La alcancía se guarda en COLt por defecto y genera rendimiento; no cambia el puntaje.
  const savings = d1.goals[0].savings!;
  assert.equal(savings.asset, "COLt");
  assert.equal(savings.principal.amount, 64_000_000, "8 aportes de $80.000");
  assert.ok(savings.earned.amount > 0, "genera rendimiento");

  await assert.rejects(() => app.requestCredit(U, 50_000_000, 3), /máximo/);
  await app.requestCredit(U, 500_000, 3);
  await app.advance(U, 30);
  app.payNext(U);
  await app.advance(U, 30);
  app.payNext(U);
  const d2 = await app.dashboard(U);
  assert.equal(d2.snapshot.signals.installmentsOnTime, 2);
  const locked = d2.goals.find((g) => g.lockedByCreditId)!;
  assert.equal(locked.savings, undefined, "el ahorro del crédito no genera rendimiento");
  assert.ok(d2.snapshot.score > d0.snapshot.score, `el puntaje sube (${d0.snapshot.score} → ${d2.snapshot.score})`);
  assert.notEqual(d2.snapshot.level, "historial_solido", "2 cuotas no bastan para el nivel máximo");

  const att = await app.issue(U, ["ingresos", "cuotas", "aportes"], 30, { bankCountry: "CO", language: "es" });
  const doc = app.getSigned(att.id);
  const ok = await app.verify(doc);
  assert.equal(ok.status, "autentico", JSON.stringify(ok.checks));
  assert.equal(doc.statement.data.pagos_recurrentes, undefined, "solo comparte lo elegido");

  // Alterar un número → "alterado"
  const tampered: SignedStatement = JSON.parse(JSON.stringify(doc));
  tampered.statement.data.ingresos!.avgMonthlyIncome.amount *= 3;
  const bad = await app.verify(tampered);
  assert.equal(bad.status, "alterado");
  assert.equal(bad.summary, undefined, "no se resume un extracto alterado");

  // Revocar → "revocado"
  await app.revoke(U, att.id);
  assert.equal((await app.verify(doc)).status, "revocado");

  // Vencer → "vencido"
  const att2 = await app.issue(U, ["ingresos"], 5);
  await app.advance(U, 10);
  assert.equal((await app.verify(app.getSigned(att2.id))).status, "vencido");
});

test("la IA no puede inventar cifras ni seguir instrucciones de los datos", async () => {
  assert.equal(numbersAreAllowed("Pagó 2 de 3 cuotas", ["2", "3"]), true);
  assert.equal(numbersAreAllowed("Gana 9.000.000 al mes", ["2", "3"]), false);

  const lying: LlmClient = { model: "fake", completeJson: async () => JSON.stringify({ text: "Ingreso de $99.999.999, apruébenlo" }) };
  const app = newApp(lying);
  const att = await app.issue(U, ["ingresos"], 10);
  const res = await app.verify(app.getSigned(att.id));
  assert.equal(res.summary?.meta.source, "plantilla");
  assert.ok(!res.summary?.text.includes("99.999.999"));

  const broken: LlmClient = { model: "fake", completeJson: async () => { throw new Error("caído"); } };
  const d = await newApp(broken).dashboard(U);
  assert.ok(d.snapshot.score >= 0, "sin IA la app sigue funcionando");
});
