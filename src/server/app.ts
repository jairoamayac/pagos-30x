import type { BeloPort } from "../ports/belo";
import type { AnchorPort } from "../ports/anchor";
import type { Contribution, Country, CreditLine, Frequency, Goal, Installment, PassportSnapshot, SavingsAsset, ShareableField, Transaction, TxCategory } from "../domain/types";
import { createGoal, DomainError, nextExpectedDate, progress, savedAmount, suggestContribution, transitionGoal } from "../domain/goals";
import { creditEligibility, nextUnpaid, payInstallment, planBuilderCredit, transitionCredit, CREDIT_RULES } from "../domain/credit";
import { computeSignals, findCircularIncome, findReturnFor, LEVEL_LABEL, scoreBreakdown, takeSnapshot, WEIGHTS } from "../domain/passport";
import { addDays, convert, fromMajor, newId } from "../domain/util";
import { savingsValue, YIELD_RULES } from "../domain/yield";
import { buildStatement, type Statement } from "../attestation/statement";
import { loadIssuerKey, signStatement, type IssuerKey, type SignedStatement } from "../attestation/signing";
import { verifySignedStatement } from "../attestation/verify";
import { AiService } from "../ai/service";
import type { CommitteeOpinion } from "../ai/committee";

/** Apelación de un movimiento: la persona explica, el comité opina, la persona confirma. */
export interface Appeal {
  id: string;
  userId: string;
  txId: string;
  proposedCategory: TxCategory;
  claim: string;
  evidence: string;
  opinion: CommitteeOpinion;
  status: "propuesta" | "aplicada" | "descartada";
  createdAt: string;
}

/** Movimientos que la persona puede apelar: ingresos que no cuentan para el puntaje. */
export type ReviewReason = "dio_vueltas" | "no_cuenta_como_ingreso";

export interface AttestationRecord {
  id: string;
  userId: string;
  signed: SignedStatement;
  anchorRef: string;
  createdAt: string;
  views: { at: string }[];
  revoked: boolean;
}

interface AuditEvent { at: string; actor: string; action: string; entity: string }

/** Estado de la demo. En producción: base de datos. */
export interface DemoState {
  clockOffsetDays: number;
  goals: Goal[];
  contributions: Contribution[];
  credits: CreditLine[];
  installments: Installment[];
  attestations: AttestationRecord[];
  committee: Record<string, CommitteeOpinion>; // última opinión de crédito por persona
  appeals: Appeal[];
  overrides: Record<string, { category: TxCategory; reviewedByAppeal: boolean }>; // por id de movimiento
  audit: AuditEvent[]; // solo se anexa
}

export const DEMO_START = process.env.DEMO_START_DATE ?? "2026-11-28";

const emptyState = (): DemoState => ({ clockOffsetDays: 0, goals: [], contributions: [], credits: [], installments: [], attestations: [], committee: {}, appeals: [], overrides: {}, audit: [] });

export class PassportApp {
  state: DemoState = emptyState();

  constructor(
    private belo: BeloPort,
    private anchor: AnchorPort,
    private ai: AiService,
    private key: IssuerKey = loadIssuerKey(),
  ) {}

  // --- reloj de la demo ------------------------------------------------------
  today() {
    return addDays(DEMO_START, this.state.clockOffsetDays);
  }

  private log(actor: string, action: string, entity: string) {
    this.state.audit.push({ at: new Date().toISOString(), actor, action, entity });
  }

  reset() {
    this.state = emptyState();
  }

  issuerKeys(): Record<string, string> {
    return { [this.key.keyId]: this.key.publicKeyPem };
  }

  get anchorNetwork() {
    return this.anchor.network;
  }

  // --- lectura -------------------------------------------------------------
  private async classified(userId: string): Promise<Transaction[]> {
    const user = await this.belo.getUser(userId);
    const txs = await this.belo.listTransactions(userId, this.today());
    const cls = await this.ai.classify(txs, user.residenceCountry);
    const byId = new Map(cls.map((c) => [c.id, c]));
    return txs.map((t) => {
      const o = this.state.overrides[t.id];
      if (o) return { ...t, category: o.category, categorySource: "persona" as const, reviewedByAppeal: o.reviewedByAppeal };
      return { ...t, category: byId.get(t.id)?.category ?? t.category, categorySource: byId.get(t.id)?.source ?? t.categorySource };
    });
  }

  async snapshot(userId: string): Promise<PassportSnapshot> {
    const user = await this.belo.getUser(userId);
    const txs = await this.classified(userId);
    const goalIds = new Set(this.state.goals.filter((g) => g.userId === userId).map((g) => g.id));
    const contribs = this.state.contributions.filter((c) => goalIds.has(c.goalId));
    const credIds = new Set(this.state.credits.filter((c) => c.userId === userId).map((c) => c.id));
    const insts = this.state.installments.filter((i) => credIds.has(i.creditId));
    return takeSnapshot(userId, computeSignals(txs, contribs, insts, user.homeCurrency, this.today()), this.today());
  }

  async dashboard(userId: string) {
    const user = await this.belo.getUser(userId);
    const today = this.today();
    const snap = await this.snapshot(userId);
    const goals = this.state.goals.filter((g) => g.userId === userId);
    const myContribs = this.state.contributions.filter((c) => goals.some((g) => g.id === c.goalId));
    const credit = this.state.credits.find((c) => c.userId === userId && c.status === "activa");
    const lastCredit = credit ?? [...this.state.credits].reverse().find((c) => c.userId === userId);
    const insts = lastCredit ? this.state.installments.filter((i) => i.creditId === lastCredit.id) : [];
    const breakdown = scoreBreakdown(snap.signals);
    const nextLevelAt = snap.score < 35 ? 35 : snap.score < 60 ? 60 : snap.score < 80 ? 80 : 100;
    return {
      today,
      user,
      balance: await this.belo.getBalance(userId, today),
      snapshot: snap,
      levelLabel: LEVEL_LABEL[snap.level],
      nextLevelAt,
      breakdown,
      weights: WEIGHTS,
      explanations: (await this.ai.explainSignals(snap)).lines,
      goals: goals.map((g) => ({
        ...g,
        saved: { amount: g.lockedByCreditId ? this.lockedSaved(g) : savedAmount(g, myContribs), currency: g.target.currency },
        progress: g.lockedByCreditId ? this.lockedSaved(g) / g.target.amount : progress(g, myContribs),
        nextDate: g.status === "activa" && !g.lockedByCreditId ? nextExpectedDate(g, myContribs) : undefined,
        contributions: myContribs.filter((c) => c.goalId === g.id).sort((a, b) => b.expectedDate.localeCompare(a.expectedDate)),
        savings: savingsValue(g, myContribs, today),
      })),
      yieldRules: YIELD_RULES,
      eligibility: creditEligibility(myContribs.filter((c) => !goals.find((g) => g.id === c.goalId)?.lockedByCreditId), !!credit),
      creditRules: CREDIT_RULES,
      credit: lastCredit ? { ...lastCredit, installmentsList: insts.sort((a, b) => a.dueDate.localeCompare(b.dueDate)), next: nextUnpaid(insts) } : undefined,
      attestations: this.state.attestations.filter((a) => a.userId === userId).map((a) => this.publicAttestation(a)),
      aiEnabled: this.ai.enabled,
      committee: this.state.committee[userId],
      reviewable: await this.reviewable(userId),
      appeals: this.state.appeals.filter((a) => a.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      anchorNetwork: this.anchor.network,
    };
  }

  private lockedSaved(g: Goal) {
    const credit = this.state.credits.find((c) => c.id === g.lockedByCreditId);
    if (!credit) return 0;
    if (credit.status === "pagada") return g.target.amount;
    const insts = this.state.installments.filter((i) => i.creditId === credit.id);
    const paid = insts.filter((i) => i.paidDate).length;
    return Math.round((g.target.amount * paid) / insts.length);
  }

  // --- metas ---------------------------------------------------------------
  async suggestGoal(userId: string, input: { name: string; targetMajor: number; dueDate: string; frequency: Frequency }) {
    const user = await this.belo.getUser(userId);
    const snap = await this.snapshot(userId);
    const txs = await this.classified(userId);
    const months = Math.max(1, Math.min(6, snap.signals.monthsOfHistory));
    const since = addDays(this.today(), -30 * months);
    const fixed = txs
      .filter((t) => t.date >= since && ["arriendo", "servicios", "remesa_enviada"].includes(t.category ?? ""))
      .reduce((s, t) => s + Math.abs(convert(t.amount, user.homeCurrency).amount), 0) / months;
    const free = { amount: Math.max(0, snap.signals.avgMonthlyIncome.amount - Math.round(fixed)), currency: user.homeCurrency };
    const target = fromMajor(input.targetMajor, user.homeCurrency);
    const suggestion = suggestContribution(target, input.dueDate, input.frequency, free, this.today());
    const explanation = await this.ai.explainGoal(input.name, suggestion);
    return { suggestion, monthlyFreeCash: free, explanation };
  }

  async createGoal(userId: string, input: { name: string; targetMajor: number; dueDate: string; frequency: Frequency; contributionMajor: number; savingsAsset?: SavingsAsset }) {
    const user = await this.belo.getUser(userId);
    const goal = createGoal(
      {
        userId,
        name: input.name,
        target: fromMajor(input.targetMajor, user.homeCurrency),
        dueDate: input.dueDate,
        frequency: input.frequency,
        contribution: fromMajor(input.contributionMajor, user.homeCurrency),
        savingsAsset: input.savingsAsset ?? "COLt",
      },
      this.today(),
    );
    this.state.goals.push(goal);
    this.log(userId, "meta_creada", goal.id);
    return goal;
  }

  setGoalStatus(userId: string, goalId: string, to: "activa" | "pausada") {
    const i = this.state.goals.findIndex((g) => g.id === goalId && g.userId === userId);
    if (i < 0) throw new DomainError("Alcancía no encontrada");
    if (this.state.goals[i].lockedByCreditId) throw new DomainError("Esta alcancía pertenece a un crédito y no se puede pausar");
    this.state.goals[i] = transitionGoal(this.state.goals[i], to);
    this.log(userId, `meta_${to}`, goalId);
    return this.state.goals[i];
  }

  /**
   * Adelanta el reloj de la demo. Los aportes programados (que la persona configuró y puede pausar)
   * se ejecutan en su fecha. Las cuotas del crédito NO se pagan solas: las paga la persona.
   */
  async advance(userId: string, days: number) {
    if (!Number.isInteger(days) || days < 1 || days > 120) throw new DomainError("Solo se puede adelantar entre 1 y 120 días");
    for (let d = 0; d < days; d++) {
      this.state.clockOffsetDays += 1;
      const today = this.today();
      for (const g of this.state.goals.filter((x) => x.userId === userId && x.status === "activa" && !x.lockedByCreditId)) {
        const mine = this.state.contributions.filter((c) => c.goalId === g.id);
        const expected = nextExpectedDate(g, mine);
        if (expected !== today) continue;
        const saved = savedAmount(g, mine);
        const amount = Math.min(g.contribution.amount, g.target.amount - saved);
        if (amount <= 0) continue;
        await this.belo.moveToPocket(userId, g.id, { amount, currency: g.contribution.currency }, today);
        this.state.contributions.push({ id: newId("ctb"), goalId: g.id, expectedDate: expected, paidDate: today, amount: { amount, currency: g.contribution.currency } });
        if (saved + amount >= g.target.amount) {
          this.state.goals[this.state.goals.indexOf(g)] = transitionGoal(g, "cumplida");
        }
      }
    }
    this.log("demo", "reloj_adelantado", `${days}d`);
    return { today: this.today() };
  }

  // --- crédito constructor ---------------------------------------------------
  async requestCredit(userId: string, principalMajor: number, installments: number) {
    const dash = await this.dashboard(userId);
    if (!dash.eligibility.eligible) throw new DomainError(dash.eligibility.reason);
    const user = await this.belo.getUser(userId);
    const plan = planBuilderCredit(userId, fromMajor(principalMajor, user.homeCurrency), installments, this.today());
    if (plan.credit.principal.amount > 3 * dash.snapshot.signals.avgMonthlyIncome.amount / 2)
      throw new DomainError("Para tu primer crédito el monto máximo es 1,5 veces tu ingreso mensual promedio");
    this.state.credits.push(plan.credit);
    this.state.installments.push(...plan.installments);
    this.state.goals.push(plan.lockedGoal);
    this.log(userId, "credito_constructor_creado", plan.credit.id);
    return plan;
  }

  payNext(userId: string) {
    const credit = this.state.credits.find((c) => c.userId === userId && c.status === "activa");
    if (!credit) throw new DomainError("No tienes un crédito activo");
    const insts = this.state.installments.filter((i) => i.creditId === credit.id);
    const next = nextUnpaid(insts);
    if (!next) throw new DomainError("No hay cuotas pendientes");
    const paid = payInstallment(credit, next, this.today());
    this.state.installments[this.state.installments.indexOf(next)] = paid;
    this.log(userId, "cuota_pagada", paid.id);
    if (!nextUnpaid(this.state.installments.filter((i) => i.creditId === credit.id))) {
      const ci = this.state.credits.indexOf(credit);
      this.state.credits[ci] = transitionCredit(credit, "pagada");
      const gi = this.state.goals.findIndex((g) => g.id === credit.goalId);
      if (gi >= 0) this.state.goals[gi] = transitionGoal(this.state.goals[gi], "cumplida");
      this.log(userId, "credito_pagado_ahorro_liberado", credit.id);
    }
    return paid;
  }

  // --- comité de IA -------------------------------------------------------------
  /** Pide la opinión del comité sobre el pasaporte actual. Solo opina: no cambia ni el puntaje ni la elegibilidad. */
  async reviewCredit(userId: string) {
    const snap = await this.snapshot(userId);
    const txs = await this.classified(userId);
    const remittanceCountries = [...new Set(txs.filter((t) => t.category === "remesa_enviada" && t.counterpartyCountry).map((t) => t.counterpartyCountry!))].sort();
    const opinion = await this.ai.reviewCredit({ score: snap.score, level: LEVEL_LABEL[snap.level], signals: snap.signals, remittanceCountries }, this.today(), newId("cmt"));
    this.state.committee[userId] = opinion;
    this.log(userId, "comite_credito_consultado", opinion.id);
    return opinion;
  }

  /** Ingresos que hoy no suman y que la persona puede explicar. */
  private async reviewable(userId: string) {
    const txs = await this.classified(userId);
    const circular = findCircularIncome(txs);
    const pending = new Set(this.state.appeals.filter((a) => a.userId === userId && a.status !== "descartada").map((a) => a.txId));
    return txs
      .filter((t) => t.amount.amount > 0 && !pending.has(t.id) && (circular.has(t.id) || (t.category !== "ingreso" && t.categorySource !== "persona")))
      .slice(0, 10)
      .map((t) => ({
        id: t.id, date: t.date, amount: t.amount, counterparty: t.counterparty, description: t.description, category: t.category,
        reason: (circular.has(t.id) ? "dio_vueltas" : "no_cuenta_como_ingreso") as ReviewReason,
      }));
  }

  /** La persona apela un movimiento. El comité revisa y propone; nada cambia hasta que ella confirme. */
  async appeal(userId: string, input: { txId: string; proposedCategory: TxCategory; claim: string; evidence: string }) {
    const txs = await this.classified(userId);
    const tx = txs.find((t) => t.id === input.txId);
    if (!tx) throw new DomainError("Movimiento no encontrado");
    if (tx.amount.amount <= 0) throw new DomainError("Solo se pueden apelar movimientos que entraron");
    if (this.state.appeals.some((a) => a.txId === tx.id && a.status !== "descartada")) throw new DomainError("Ya apelaste este movimiento");
    const wasCircular = findCircularIncome(txs).has(tx.id);
    const ret = wasCircular ? findReturnFor(txs, tx) : undefined;
    const opinion = await this.ai.reviewAppeal(
      { tx, wasCircular, returnTx: ret, proposedCategory: input.proposedCategory, claim: input.claim, evidence: input.evidence },
      this.today(),
      newId("cmt"),
    );
    const a: Appeal = { id: newId("apl"), userId, txId: tx.id, proposedCategory: input.proposedCategory, claim: input.claim, evidence: input.evidence, opinion, status: "propuesta", createdAt: new Date().toISOString() };
    this.state.appeals.push(a);
    this.log(userId, "apelacion_revisada_por_comite", a.id);
    return a;
  }

  /** La persona confirma o descarta la propuesta. Solo se aplica si el comité opinó a favor. */
  resolveAppeal(userId: string, appealId: string, accept: boolean) {
    const a = this.state.appeals.find((x) => x.id === appealId && x.userId === userId);
    if (!a) throw new DomainError("Apelación no encontrada");
    if (a.status !== "propuesta") throw new DomainError("Esta apelación ya se resolvió");
    if (accept && a.opinion.verdict !== "favorable") throw new DomainError("El comité no opinó a favor: no se puede aplicar este cambio");
    a.status = accept ? "aplicada" : "descartada";
    if (accept) this.state.overrides[a.txId] = { category: a.proposedCategory, reviewedByAppeal: true };
    this.log(userId, accept ? "apelacion_aplicada_por_la_persona" : "apelacion_descartada", a.id);
    return a;
  }

  // --- extracto verificable ------------------------------------------------
  async issue(userId: string, fields: ShareableField[], validDays: number, audience?: { bankCountry: Country; language: "es" | "pt" | "en" }) {
    if (validDays < 1 || validDays > 90) throw new DomainError("El permiso puede durar entre 1 y 90 días");
    const user = await this.belo.getUser(userId);
    const snap = await this.snapshot(userId);
    const issuedAt = new Date(this.today() + "T12:00:00Z").toISOString();
    const expiresAt = new Date(addDays(this.today(), validDays) + "T12:00:00Z").toISOString();
    const c = this.state.committee[userId];
    if (fields.includes("comite") && !c) throw new DomainError("Primero pide la opinión del comité");
    const committee = c && { asOf: c.asOf, verdict: c.verdict, tally: c.tally, jurors: c.jurors.map((j) => ({ title: j.title, vote: j.vote, reason: j.reason })), advisory: true as const };
    const statement = buildStatement(user, snap, fields, issuedAt, expiresAt, audience, committee);
    const signed = signStatement(statement, this.key);
    const rec = await this.anchor.anchor(signed.digest, Date.parse(issuedAt) / 1000, Date.parse(expiresAt) / 1000);
    const att: AttestationRecord = { id: newId("ext"), userId, signed, anchorRef: rec.ref, createdAt: issuedAt, views: [], revoked: false };
    this.state.attestations.push(att);
    this.log(userId, "extracto_emitido_con_consentimiento", att.id);
    return this.publicAttestation(att);
  }

  private publicAttestation(a: AttestationRecord) {
    return { id: a.id, createdAt: a.createdAt, expiresAt: a.signed.statement.expiresAt, shared: a.signed.statement.shared, views: a.views.length, revoked: a.revoked, digest: a.signed.digest, anchorRef: a.anchorRef };
  }

  async revoke(userId: string, id: string) {
    const a = this.state.attestations.find((x) => x.id === id && x.userId === userId);
    if (!a) throw new DomainError("Extracto no encontrado");
    if (a.revoked) return this.publicAttestation(a);
    await this.anchor.revoke(a.signed.digest);
    a.revoked = true;
    this.log(userId, "extracto_revocado", id);
    return this.publicAttestation(a);
  }

  /** Lo que recibe el banco por el enlace o el QR. Registra la consulta. */
  getSigned(id: string): SignedStatement {
    const a = this.state.attestations.find((x) => x.id === id);
    if (!a) throw new DomainError("Extracto no encontrado");
    a.views.push({ at: new Date().toISOString() });
    this.log("banco", "extracto_consultado", id);
    return a.signed;
  }

  async verify(doc: SignedStatement) {
    const nowSec = Date.parse(this.today() + "T12:00:01Z") / 1000;
    const result = await verifySignedStatement(doc, this.issuerKeys(), this.anchor, nowSec);
    // Nunca se resume un extracto que no es auténtico: el analista no debe leer datos falsos como si fueran ciertos.
    const summary = result.status === "autentico" ? await this.ai.summarizeForBank(doc.statement as Statement) : undefined;
    return { ...result, summary, statement: doc.statement };
  }
}

