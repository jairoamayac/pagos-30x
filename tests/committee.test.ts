import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryAnchor } from "../src/adapters/memory-anchor";
import { MockBeloAdapter } from "../src/adapters/mock-belo";
import { AiService } from "../src/ai/service";
import { tallyVotes, type JurorOpinion } from "../src/ai/committee";
import { PassportApp } from "../src/server/app";
import { verifySignedStatement } from "../src/attestation/verify";
import type { LlmClient } from "../src/ai/llm";

const U = "user_maria";
const newApp = (llm?: LlmClient) => new PassportApp(new MockBeloAdapter(), new MemoryAnchor(), new AiService(llm));
const j = (vote: JurorOpinion["vote"]): JurorOpinion => ({ lens: "x", title: "x", vote, reason: "", source: "reglas" });

test("mayoría de 2 gana; tres votos distintos piden más evidencia", () => {
  assert.equal(tallyVotes([j("favorable"), j("favorable"), j("desfavorable")]).verdict, "favorable");
  assert.equal(tallyVotes([j("favorable"), j("con_reservas"), j("desfavorable")]).verdict, "necesita_mas_evidencia");
});

test("el comité opina sin modelo (reglas) y no cambia el puntaje", async () => {
  const app = newApp();
  const before = (await app.snapshot(U)).score;
  const op = await app.reviewCredit(U);
  assert.equal(op.jurors.length, 3);
  assert.ok(op.jurors.every((x) => x.source === "reglas"));
  assert.equal(op.advisory, true);
  // María tiene un ingreso que dio vueltas: el jurado de fraude tiene reservas.
  assert.equal(op.jurors.find((x) => x.lens === "fraude")!.vote, "con_reservas");
  assert.equal((await app.snapshot(U)).score, before);
});

test("si un jurado de IA inventa cifras, vota la regla", async () => {
  const llm: LlmClient = { model: "fake", completeJson: async () => JSON.stringify({ vote: "favorable", reason: "Gana 99.999.999 al mes" }) };
  const op = await newApp(llm).reviewCredit(U);
  assert.ok(op.jurors.every((x) => x.source === "reglas"));
});

test("los jurados de IA votan cuando respetan las reglas", async () => {
  const llm: LlmClient = { model: "fake", completeJson: async () => JSON.stringify({ vote: "favorable", reason: "Patrón constante de ingresos." }) };
  const op = await newApp(llm).reviewCredit(U);
  assert.ok(op.jurors.every((x) => x.source === "ia"));
  assert.equal(op.verdict, "favorable");
  assert.equal(op.model, "fake");
});

test("apelación de un ingreso que se devolvió: el comité no opina a favor y no se puede aplicar", async () => {
  const app = newApp();
  const dash = await app.dashboard(U);
  const juan = dash.reviewable.find((t) => t.counterparty === "Juan Pérez")!;
  assert.equal(juan.reason, "dio_vueltas");
  const a = await app.appeal(U, { txId: juan.id, proposedCategory: "ingreso", claim: "Era un pago de un cliente", evidence: "Tengo la factura" });
  assert.notEqual(a.opinion.verdict, "favorable");
  assert.throws(() => app.resolveAppeal(U, a.id, true), /no opinó a favor/);
});

test("apelación con factura de un pago por Nequi: el comité opina a favor, la persona confirma y sube el ingreso", async () => {
  const app = newApp();
  const before = (await app.snapshot(U)).signals.avgMonthlyIncome.amount;
  const dash = await app.dashboard(U);
  const nequi = dash.reviewable.find((t) => t.counterparty === "Dayana Mora")!;
  assert.equal(nequi.reason, "no_cuenta_como_ingreso");
  const a = await app.appeal(U, {
    txId: nequi.id, proposedCategory: "ingreso",
    claim: "Dayana es una clienta: me pagó un logo por Nequi y lo pasé a belo",
    evidence: "Factura electrónica FE-118 a nombre de Dayana Mora por diseño de logo",
  });
  assert.equal(a.opinion.verdict, "favorable");
  // Nada cambia hasta que la persona confirma.
  assert.equal((await app.snapshot(U)).signals.avgMonthlyIncome.amount, before);
  app.resolveAppeal(U, a.id, true);
  assert.ok((await app.snapshot(U)).signals.avgMonthlyIncome.amount > before);
  assert.throws(() => app.resolveAppeal(U, a.id, true), /ya se resolvió/);
});

test("el extracto le dice al banco qué ingresos cuentan por apelación (transparencia)", async () => {
  const app = newApp();
  // Sin apelaciones: el extracto lo dice en cero.
  const clean = app.getSigned((await app.issue(U, ["ingresos"], 30)).id);
  assert.deepEqual(clean.statement.data.ingresos?.fromAppeals.count, 0);

  const before = await app.snapshot(U);
  const nequi = (await app.dashboard(U)).reviewable.find((t) => t.counterparty === "Dayana Mora")!;
  const a = await app.appeal(U, {
    txId: nequi.id, proposedCategory: "ingreso",
    claim: "Dayana es una clienta: me pagó un logo por Nequi y lo pasé a belo",
    evidence: "Factura electrónica FE-118 a nombre de Dayana Mora por diseño de logo",
  });
  app.resolveAppeal(U, a.id, true);
  const after = await app.snapshot(U);
  assert.equal(after.signals.appealedIncomeCount, 1);
  assert.equal(after.signals.appealedIncomeTotal.amount, nequi.amount.amount);
  assert.equal(after.score, before.score, "informarlo no cambia el puntaje");

  const signed = app.getSigned((await app.issue(U, ["ingresos"], 30)).id);
  assert.equal(signed.statement.data.ingresos?.fromAppeals.count, 1, "va firmado en el extracto");
  const v = await app.verify(signed);
  assert.equal(v.status, "autentico");
  assert.match(v.summary!.text, /apelación/, "el resumen para el banco lo menciona");
});

test("la opinión del comité viaja firmada en el extracto y alterarla se detecta", async () => {
  const app = newApp();
  await assert.rejects(app.issue(U, ["ingresos", "comite"], 30), /comité/);
  await app.reviewCredit(U);
  const issued = await app.issue(U, ["ingresos", "comite"], 30);
  const signed = app.getSigned(issued.id);
  assert.equal(signed.statement.data.comite?.jurors.length, 3);
  const ok = await app.verify(signed);
  assert.equal(ok.status, "autentico");
  const copy = JSON.parse(JSON.stringify(signed));
  copy.statement.data.comite.verdict = "favorable";
  copy.statement.data.comite.tally = { favorable: 3, con_reservas: 0, desfavorable: 0 };
  const bad = await verifySignedStatement(copy, app.issuerKeys(), new MemoryAnchor(), Date.now() / 1000);
  assert.notEqual(bad.status, "autentico");
});
