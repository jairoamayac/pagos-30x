import type { BeloPort } from "../ports/belo";
import type { AnchorPort } from "../ports/anchor";
import type { Bonus, Contribution, Country, CreditLine, Frequency, Goal, Installment, Mandate, Money, PassportSnapshot, SavingsAsset, ShareableField, Transaction, TxCategory, VenueSwitch } from "../domain/types";
import { createGoal, DomainError, FREQUENCY_DAYS, nextExpectedDate, progress, savedAmount, suggestContribution, transitionGoal } from "../domain/goals";
import { creditEligibility, nextUnpaid, payInstallment, planBuilderCredit, transitionCredit, CREDIT_RULES } from "../domain/credit";
import { computeSignals, findCircularIncome, findReturnFor, LEVEL_LABEL, scoreBreakdown, takeSnapshot, WEIGHTS } from "../domain/passport";
import { addDays, convert, daysBetween, fromMajor, newId } from "../domain/util";
import { savingsValue, YIELD_RULES } from "../domain/yield";
import { catalogByCurrency, DEFAULT_MANDATE, goalVenue, RATES_AS_OF } from "../domain/venues";
import { INCENTIVE_RULES, poolCycle, simulatedCohort, streakBonus, streakOf, ticketsFor, tierFor, withdrawalTerms, type PoolCycle } from "../domain/incentives";
import { drawCommit, runDraw, verifyDraw, type DrawResult } from "../domain/draw";
import { natilleraById, natilleraView, type NatilleraView } from "../domain/natillera";
import { coachNudges, type CoachGoalFacts } from "../domain/coach";
import { creditAdvice, type CreditAdvice } from "../domain/credit-advice";
import { agentView, cycleEnd, type PrizeContext } from "../domain/agent";
import { JAIRO_ID, JAIRO_PRIZE_CONSENT, jairoContributions, jairoGoals } from "../adapters/demo-seed";
import { buildStatement, type Statement } from "../attestation/statement";
import { loadIssuerKey, signStatement, type IssuerKey, type SignedStatement } from "../attestation/signing";
import { verifySignedStatement } from "../attestation/verify";
import { AiService, type AiMeta } from "../ai/service";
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

/** Cierre de un ciclo del pozo de constancia: lo que entró, lo que se repartió y el sorteo. */
export interface CycleRecord {
  index: number;
  date: string;
  pool: PoolCycle;
  draw: DrawResult;
  winnerUserId?: string;
  prize?: Money;
  streakPaidCop: number;
}

/** Rendimiento que una persona dejó en el pozo al retirar antes de tiempo. Alimenta el ciclo abierto. */
interface Forfeit { date: string; cycle: number; amountCop: number; goalId: string }

/** Estado de la demo. En producción: base de datos. */
export interface DemoState {
  clockOffsetDays: number;
  goals: Goal[];
  contributions: Contribution[];
  credits: CreditLine[];
  installments: Installment[];
  attestations: AttestationRecord[];
  switches: VenueSwitch[];
  bonuses: Bonus[];
  cycles: CycleRecord[];
  forfeits: Forfeit[];
  /** Consentimiento para el sorteo: persona → fecha en que aceptó. */
  prizeOptIn: Record<string, string>;
  committee: Record<string, CommitteeOpinion>; // última opinión de crédito por persona
  appeals: Appeal[];
  overrides: Record<string, { category: TxCategory; reviewedByAppeal: boolean }>; // por id de movimiento
  audit: AuditEvent[]; // solo se anexa
}

export const DEMO_START = process.env.DEMO_START_DATE ?? "2026-11-28";

const emptyState = (): DemoState => ({
  clockOffsetDays: 0, goals: [], contributions: [], credits: [], installments: [], attestations: [],
  switches: [], bonuses: [], cycles: [], forfeits: [], prizeOptIn: {},
  committee: {}, appeals: [], overrides: {}, audit: [],
});

/** María empieza sin alcancías (su guion las crea). Jairo ya ahorra desde diciembre de 2025. */
const seededState = (): DemoState => ({
  ...emptyState(),
  goals: jairoGoals(),
  contributions: jairoContributions(),
  prizeOptIn: { [JAIRO_ID]: JAIRO_PRIZE_CONSENT },
});

const pctLabel = (x: number) => `${(x * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`;
const simLabel = (id: string) => `Ahorrador ${id.replace(/^sim-/, "")}`;

type AgentCtx = { pool: PoolCycle; today: string };

export class PassportApp {
  state: DemoState = seededState();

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

  /** Ciclo del pozo que está abierto hoy. El ciclo k cierra en DEMO_START + 28·k. */
  private openCycle() {
    return Math.floor(daysBetween(DEMO_START, this.today()) / INCENTIVE_RULES.cycleDays) + 1;
  }

  private log(actor: string, action: string, entity: string) {
    this.state.audit.push({ at: new Date().toISOString(), actor, action, entity });
  }

  reset() {
    this.state = seededState();
    this.belo.resetDemo?.();
  }

  issuerKeys(): Record<string, string> {
    return { [this.key.keyId]: this.key.publicKeyPem };
  }

  get anchorNetwork() {
    return this.anchor.network;
  }

  // --- ayudas de estado ------------------------------------------------------
  private goalIndex(userId: string, goalId: string) {
    const i = this.state.goals.findIndex((g) => g.id === goalId && g.userId === userId);
    if (i < 0) throw new DomainError("Alcancía no encontrada");
    return i;
  }

  private contribsOf(goalId: string) {
    return this.state.contributions.filter((c) => c.goalId === goalId);
  }

  private extrasOf(goalId: string) {
    return { switches: this.state.switches.filter((s) => s.goalId === goalId), bonuses: this.state.bonuses.filter((b) => b.goalId === goalId) };
  }

  private valueOf(g: Goal, today: string) {
    return savingsValue(g, this.contribsOf(g.id), today, this.extrasOf(g.id));
  }

  /** Alcancías que reciben bono de racha al cierre del ciclo: activas, con rendimiento y con nivel de racha. */
  private streakTargets(today: string) {
    const out: { goal: Goal; value: Money; bonusApy: number }[] = [];
    for (const g of this.state.goals) {
      if (g.status !== "activa" || g.lockedByCreditId || !goalVenue(g)) continue;
      const bonusApy = tierFor(streakOf(this.contribsOf(g.id))).tier.bonusApy;
      const v = this.valueOf(g, today);
      if (bonusApy > 0 && v && v.value.amount > 0) out.push({ goal: g, value: v.value, bonusApy });
    }
    return out;
  }

  private streakDemandCop(today: string) {
    const days = INCENTIVE_RULES.cycleDays / 365;
    return this.streakTargets(today).reduce((s, t) => s + convert(t.value, "COP").amount * t.bonusApy * days, 0);
  }

  private poolFor(k: number, streakDemandCop: number) {
    const forfeitsCop = this.state.forfeits.filter((f) => f.cycle === k).reduce((s, f) => s + f.amountCop, 0);
    return poolCycle(k, { forfeitsCop, streakDemandCop });
  }

  /** Boletos de una persona: saldo total con rendimiento y su mejor nivel de racha. */
  private userTickets(userId: string, today: string) {
    let balanceCop = 0;
    let tierIndex = 0;
    for (const g of this.state.goals) {
      if (g.userId !== userId || g.lockedByCreditId || g.status === "retirada") continue;
      const v = this.valueOf(g, today);
      if (!v) continue;
      balanceCop += convert(v.value, "COP").amount;
      if (g.status === "activa") tierIndex = Math.max(tierIndex, tierFor(streakOf(this.contribsOf(g.id))).index);
    }
    return balanceCop > 0 ? ticketsFor(balanceCop, tierIndex) : 0;
  }

  private realEntries(today: string) {
    return Object.entries(this.state.prizeOptIn)
      .filter(([, since]) => since <= today)
      .map(([id]) => ({ id, tickets: this.userTickets(id, today) }))
      .filter((e) => e.tickets > 0);
  }

  private prizeContext(userId: string, pool: PoolCycle, today: string): PrizeContext {
    const others = this.realEntries(today).filter((e) => e.id !== userId).reduce((s, e) => s + e.tickets, 0);
    return { optedIn: !!this.state.prizeOptIn[userId], potCop: pool.prizePot.amount, cohortTickets: pool.cohortTickets + others };
  }

  private ctxNow(): AgentCtx {
    const today = this.today();
    return { today, pool: this.poolFor(this.openCycle(), this.streakDemandCop(today)) };
  }

  /** Vista del agente de una alcancía, con el sorteo del ciclo abierto y la natillera si aplica. */
  private agentOf(g: Goal, ctx: AgentCtx = this.ctxNow()) {
    const { today, pool } = ctx;
    const mine = this.contribsOf(g.id);
    const nat = g.groupId ? natilleraById(g.groupId) : undefined;
    let natillera: NatilleraView | undefined;
    let groupBonus: Money | undefined;
    if (nat) {
      natillera = natilleraView(nat, today, mine, g.target.currency);
      // Lo que la persona deja de ganar del bono de grupo si no aporta este mes.
      if (natillera.userPending && g.status === "activa")
        groupBonus = { amount: Math.floor(((savedAmount(g, mine) + g.contribution.amount) * nat.groupBonusApy * nat.periodDays) / 365), currency: g.target.currency };
    }
    const prize = this.prizeContext(g.userId, pool, today);
    const view = agentView({ goal: g, contributions: mine, ...this.extrasOf(g.id), today, prize, groupBonus });
    return { view, natillera, groupBonus };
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
      // Últimos movimientos para el Inicio, como en la app de belo.
      movements: (await this.belo.listTransactions(userId, today)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4),
      snapshot: snap,
      levelLabel: LEVEL_LABEL[snap.level],
      nextLevelAt,
      breakdown,
      weights: WEIGHTS,
      explanations: (await this.ai.explainSignals(snap)).lines,
      goals: goals.map((g) => {
        const extras = this.extrasOf(g.id);
        const mine = this.contribsOf(g.id);
        return {
          ...g,
          saved: { amount: g.lockedByCreditId ? this.lockedSaved(g) : savedAmount(g, myContribs), currency: g.target.currency },
          progress: g.lockedByCreditId ? this.lockedSaved(g) / g.target.amount : progress(g, myContribs),
          nextDate: g.status === "activa" && !g.lockedByCreditId ? nextExpectedDate(g, myContribs) : undefined,
          contributions: mine.sort((a, b) => b.expectedDate.localeCompare(a.expectedDate)),
          savings: savingsValue(g, myContribs, today, extras),
          venue: g.lockedByCreditId ? undefined : goalVenue(g),
          bonuses: extras.bonuses,
          switches: extras.switches,
          streak: streakOf(mine),
        };
      }),
      yieldRules: YIELD_RULES,
      eligibility: creditEligibility(myContribs.filter((c) => !goals.find((g) => g.id === c.goalId)?.lockedByCreditId), !!credit),
      creditRules: CREDIT_RULES,
      credit: lastCredit ? { ...lastCredit, installmentsList: insts.sort((a, b) => a.dueDate.localeCompare(b.dueDate)), next: nextUnpaid(insts) } : undefined,
      attestations: this.state.attestations.filter((a) => a.userId === userId).map((a) => this.publicAttestation(a)),
      aiEnabled: this.ai.enabled,
      advice: await this.creditAdviceFor(userId),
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
  /**
   * Plata libre al mes: ingreso promedio menos gastos fijos (arriendo, servicios, remesas).
   * La usan la sugerencia de aporte y el asesor de crédito, para que ambos midan con la misma vara.
   */
  private async monthlyFreeCash(userId: string): Promise<Money> {
    const user = await this.belo.getUser(userId);
    const snap = await this.snapshot(userId);
    const txs = await this.classified(userId);
    const months = Math.max(1, Math.min(6, snap.signals.monthsOfHistory));
    const since = addDays(this.today(), -30 * months);
    const fixed = txs
      .filter((t) => t.date >= since && ["arriendo", "servicios", "remesa_enviada"].includes(t.category ?? ""))
      .reduce((s, t) => s + Math.abs(convert(t.amount, user.homeCurrency).amount), 0) / months;
    return { amount: Math.max(0, snap.signals.avgMonthlyIncome.amount - Math.round(fixed)), currency: user.homeCurrency };
  }

  async suggestGoal(userId: string, input: { name: string; targetMajor: number; dueDate: string; frequency: Frequency }) {
    const user = await this.belo.getUser(userId);
    const free = await this.monthlyFreeCash(userId);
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
    const i = this.goalIndex(userId, goalId);
    if (this.state.goals[i].lockedByCreditId) throw new DomainError("Esta alcancía pertenece a un crédito y no se puede pausar");
    this.state.goals[i] = transitionGoal(this.state.goals[i], to);
    this.log(userId, `meta_${to}`, goalId);
    return this.state.goals[i];
  }

  /**
   * Adelanta el reloj de la demo para todas las personas. Cada día:
   *  1. Se ejecutan los aportes programados (que la persona configuró y puede pausar).
   *  2. Si una natillera llegó a su fecha, se paga el bono del grupo por los meses completos.
   *  3. Si cierra un ciclo de 28 días, se pagan los bonos de racha y se hace el sorteo.
   * Las cuotas del crédito NO se pagan solas: las paga la persona. Nada de esto mueve plata entre opciones:
   * eso solo pasa cuando la persona confirma una propuesta del agente.
   */
  async advance(userId: string, days: number) {
    if (!Number.isInteger(days) || days < 1 || days > 120) throw new DomainError("Solo se puede adelantar entre 1 y 120 días");
    for (let d = 0; d < days; d++) {
      this.state.clockOffsetDays += 1;
      const today = this.today();
      for (const g of this.state.goals.filter((x) => x.status === "activa" && !x.lockedByCreditId)) {
        const mine = this.contribsOf(g.id);
        const expected = nextExpectedDate(g, mine);
        if (expected !== today) continue;
        const saved = savedAmount(g, mine);
        const amount = Math.min(g.contribution.amount, g.target.amount - saved);
        if (amount <= 0) continue;
        await this.belo.moveToPocket(g.userId, g.id, { amount, currency: g.contribution.currency }, today);
        this.state.contributions.push({ id: newId("ctb"), goalId: g.id, expectedDate: expected, paidDate: today, amount: { amount, currency: g.contribution.currency } });
        if (saved + amount >= g.target.amount) {
          this.state.goals[this.state.goals.indexOf(g)] = transitionGoal(g, "cumplida");
        }
      }
      this.payGroupBonuses(today);
      const elapsed = daysBetween(DEMO_START, today);
      if (elapsed > 0 && elapsed % INCENTIVE_RULES.cycleDays === 0) this.closeCycle(elapsed / INCENTIVE_RULES.cycleDays, today);
    }
    this.log(userId, "reloj_adelantado", `${days}d`);
    return { today: this.today() };
  }

  /** En la fecha de la natillera, cada integrante recibe su parte del bono por los meses en que todos cumplieron. */
  private payGroupBonuses(today: string) {
    for (const g of this.state.goals) {
      if (!g.groupId || g.status === "retirada" || g.lockedByCreditId) continue;
      const nat = natilleraById(g.groupId);
      if (!nat || today < nat.dueDate) continue;
      if (this.state.bonuses.some((b) => b.goalId === g.id && b.kind === "grupo")) continue;
      const v = natilleraView(nat, today, this.contribsOf(g.id), g.target.currency);
      if (v.closedMonths < nat.months || v.userBonus.amount <= 0) continue;
      this.state.bonuses.push({ id: newId("bon"), goalId: g.id, date: today, amount: v.userBonus, kind: "grupo" });
      this.log(g.userId, "bono_grupo_pagado", g.id);
    }
  }

  /** Cierre del ciclo k: bonos de racha según la cobertura del pozo y sorteo verificable con el 40 % del pozo. */
  private closeCycle(k: number, today: string) {
    const days = INCENTIVE_RULES.cycleDays / 365;
    const targets = this.streakTargets(today);
    const pool = this.poolFor(k, targets.reduce((s, t) => s + convert(t.value, "COP").amount * t.bonusApy * days, 0));
    let streakPaidCop = 0;
    for (const t of targets) {
      const amount = streakBonus(t.value, t.bonusApy, pool.coverage);
      if (amount.amount <= 0) continue;
      this.state.bonuses.push({ id: newId("bon"), goalId: t.goal.id, date: today, amount, kind: "racha", cycle: k });
      streakPaidCop += convert(amount, "COP").amount;
    }
    const real = this.realEntries(today);
    const cohort = simulatedCohort().filter((s) => s.optedIn).map((s) => ({ id: s.id, tickets: ticketsFor(s.balanceCop, s.tierIndex) }));
    const draw = runDraw(k, [...cohort, ...real]);
    let winnerUserId: string | undefined;
    let prize: Money | undefined;
    if (draw.winnerId && real.some((e) => e.id === draw.winnerId)) {
      winnerUserId = draw.winnerId;
      const goal = this.state.goals
        .filter((g) => g.userId === winnerUserId && g.status === "activa" && !g.lockedByCreditId && goalVenue(g))
        .sort((a, b) => (this.valueOf(b, today)?.value.amount ?? 0) - (this.valueOf(a, today)?.value.amount ?? 0))[0];
      if (goal) {
        prize = convert(pool.prizePot, goal.target.currency);
        this.state.bonuses.push({ id: newId("bon"), goalId: goal.id, date: today, amount: prize, kind: "premio", cycle: k });
      }
    }
    this.state.cycles.push({ index: k, date: today, pool, draw, winnerUserId, prize, streakPaidCop });
    this.log("pozo", "ciclo_cerrado", `ciclo_${k}`);
  }

  // --- agente de rendimiento y mecanismos para mantener el ahorro --------------
  agentFor(userId: string, goalId: string) {
    const g = this.state.goals[this.goalIndex(userId, goalId)];
    const { view, natillera, groupBonus } = this.agentOf(g);
    return {
      goalId,
      today: this.today(),
      ...view,
      mandate: g.mandate ?? DEFAULT_MANDATE,
      mandateApproved: !!g.mandate?.approvedAt,
      defaultMandate: DEFAULT_MANDATE,
      prizeOptedIn: !!this.state.prizeOptIn[userId],
      natillera,
      groupBonus,
      withdrawn: g.withdrawn,
    };
  }

  /** Límites que la persona aprueba. Filtran lo que el agente puede proponer; cada movimiento igual se confirma. */
  setMandate(userId: string, goalId: string, mandate: Omit<Mandate, "approvedAt">) {
    const i = this.goalIndex(userId, goalId);
    if (mandate.minApyDelta < 0 || mandate.minApyDelta > 0.05) throw new DomainError("La diferencia mínima de tasa debe estar entre 0 % y 5 %");
    if (!Number.isInteger(mandate.maxSwitchesPer90d) || mandate.maxSwitchesPer90d < 0 || mandate.maxSwitchesPer90d > 3)
      throw new DomainError("Se permiten entre 0 y 3 movimientos cada 90 días");
    this.state.goals[i] = { ...this.state.goals[i], mandate: { ...mandate, approvedAt: this.today() } };
    this.log(userId, "limites_agente_aprobados", goalId);
    return this.state.goals[i].mandate!;
  }

  /** Mueve el ahorro a otra opción de la MISMA moneda. Solo si la persona lo confirmó y la opción cumple sus límites. */
  switchVenue(userId: string, goalId: string, toVenueId: string) {
    const i = this.goalIndex(userId, goalId);
    const g = this.state.goals[i];
    if (g.lockedByCreditId) throw new DomainError("El ahorro del crédito constructor no se mueve");
    if (g.status === "retirada" || g.status === "cumplida") throw new DomainError("Esta alcancía ya terminó");
    const { view } = this.agentOf(g);
    const cand = view.evaluation?.candidates.find((c) => c.venue.id === toVenueId);
    if (!view.venue || !cand) throw new DomainError("Esa opción no está disponible para esta alcancía");
    if (cand.status === "excluida") throw new DomainError(cand.reason);
    const sw: VenueSwitch = { id: newId("swt"), goalId, date: this.today(), fromVenueId: view.venue.id, toVenueId, cost: cand.cost };
    this.state.switches.push(sw);
    this.state.goals[i] = { ...g, venueId: cand.venue.id, savingsAsset: cand.venue.asset };
    this.log(userId, "ahorro_movido_con_confirmacion", sw.id);
    return { goal: this.state.goals[i], switch: sw, venue: cand.venue };
  }

  /**
   * Retira una alcancía. En la fecha o con la meta cumplida se recibe todo; antes, el capital completo
   * y el rendimiento pasa al pozo de constancia (lo reciben quienes siguen ahorrando).
   */
  async withdrawGoal(userId: string, goalId: string) {
    const i = this.goalIndex(userId, goalId);
    const g = this.state.goals[i];
    if (g.lockedByCreditId) throw new DomainError("Esta alcancía se libera al pagar el crédito");
    if (g.status === "retirada") throw new DomainError("Esta alcancía ya se retiró");
    const today = this.today();
    const v = this.valueOf(g, today);
    const saved: Money = { amount: savedAmount(g, this.contribsOf(g.id)), currency: g.target.currency };
    const early = today < g.dueDate && g.status !== "cumplida";
    const terms = withdrawalTerms({ value: v?.value ?? saved, principal: v?.principal ?? saved, early });
    if (terms.returned.amount > 0) await this.belo.moveFromPocket(userId, goalId, terms.returned, today);
    if (terms.forfeited.amount > 0)
      this.state.forfeits.push({ date: today, cycle: this.openCycle(), amountCop: convert(terms.forfeited, "COP").amount, goalId });
    this.state.goals[i] = { ...transitionGoal(g, "retirada"), withdrawn: { date: today, ...terms } };
    this.log(userId, early ? "alcancia_retirada_antes" : "alcancia_retirada", goalId);
    return { goal: this.state.goals[i], ...terms, early };
  }

  setPrizeOptIn(userId: string, on: boolean) {
    if (on) this.state.prizeOptIn[userId] ??= this.today();
    else delete this.state.prizeOptIn[userId];
    this.log(userId, on ? "sorteo_aceptado" : "sorteo_cancelado", "sorteo");
    return { optedIn: on, since: this.state.prizeOptIn[userId] };
  }

  /** Pestaña Crecer: mensajes del coach, rachas, natillera, sorteo, pozo y catálogo de opciones. */
  async grow(userId: string) {
    const ctx = this.ctxNow();
    const { today, pool } = ctx;
    const k = this.openCycle();
    const goals = this.state.goals.filter((g) => g.userId === userId && !g.lockedByCreditId);
    const facts: CoachGoalFacts[] = [];
    const streaks = [];
    let natillera: (NatilleraView & { goalId: string; goalStatus: Goal["status"] }) | undefined;
    for (const g of goals) {
      const mine = this.contribsOf(g.id);
      const { view, natillera: nv } = this.agentOf(g, ctx);
      if (nv) natillera = { ...nv, goalId: g.id, goalStatus: g.status };
      if (g.status === "retirada") continue;
      const best = view.evaluation?.best;
      facts.push({
        goalId: g.id,
        name: g.name,
        status: g.status,
        streak: view.streak,
        tierLabel: view.tier.tier.label,
        nextTier: view.tier.next ? { label: view.tier.next.tier.label, missing: view.tier.next.missing, bonusApyPct: pctLabel(view.tier.next.tier.bonusApy) } : undefined,
        progress: progress(g, mine),
        nextDate: g.status === "activa" ? nextExpectedDate(g, mine) : undefined,
        daysToDue: view.daysLeft,
        proposal: best ? { toLabel: best.venue.label, deltaApyPct: pctLabel(best.deltaApy), net: best.net } : undefined,
        natillera: nv ? { pending: nv.pending, userPending: nv.userPending, atRisk: nv.atRiskCop, completeMonths: nv.completeMonths } : undefined,
        earned: view.savings?.earned,
      });
      streaks.push({ goalId: g.id, name: g.name, status: g.status, streak: view.streak, tier: view.tier.tier, tierIndex: view.tier.index, next: view.tier.next, venue: view.venue, savings: view.savings });
    }

    const prizeCtx = this.prizeContext(userId, pool, today);
    const tickets = this.userTickets(userId, today);
    const myBonuses = this.state.bonuses
      .filter((b) => goals.some((g) => g.id === b.goalId))
      .map((b) => ({ ...b, goalName: goals.find((g) => g.id === b.goalId)!.name }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    const recent = myBonuses.find((b) => b.date > addDays(today, -14));
    const nudges = coachNudges({
      goals: facts,
      prize: { optedIn: prizeCtx.optedIn, tickets, pot: pool.prizePot, nextDrawDate: cycleEnd(DEMO_START, k) },
      lastBonus: recent ? { amount: recent.amount, kind: recent.kind, goalName: recent.goalName, date: recent.date } : undefined,
      credit: await this.creditAdviceFor(userId),
    }).slice(0, 4);
    const written = await Promise.all(nudges.map((n) => this.ai.coachMessage(n)));

    return {
      today,
      rules: INCENTIVE_RULES,
      nudges: nudges.map((n, i) => ({ ...n, text: written[i].text, source: written[i].meta.source })),
      streaks,
      natillera,
      prize: {
        optedIn: prizeCtx.optedIn,
        since: this.state.prizeOptIn[userId],
        tickets,
        otherTickets: prizeCtx.cohortTickets,
        odds: tickets > 0 ? tickets / (prizeCtx.cohortTickets + tickets) : 0,
        pot: pool.prizePot,
        cycle: k,
        nextDrawDate: cycleEnd(DEMO_START, k),
        commit: drawCommit(k),
      },
      draws: [...this.state.cycles].reverse().map((c) => ({
        cycle: c.index,
        date: c.date,
        commit: c.draw.commit,
        salt: c.draw.salt,
        totalTickets: c.draw.totalTickets,
        winningTicket: c.draw.winningTicket,
        winner: !c.draw.winnerId ? "Sin boletos" : c.winnerUserId === userId ? "Tú" : c.winnerUserId ? "Otra persona de la demo" : simLabel(c.draw.winnerId),
        mine: c.winnerUserId === userId,
        prize: c.prize ?? c.pool.prizePot,
        verified: verifyDraw(c.draw),
      })),
      pool: { ...pool, cycle: k },
      pastPools: this.state.cycles.map((c) => ({ cycle: c.index, date: c.date, inflow: c.pool.inflow, prizePot: c.pool.prizePot, streakBudget: c.pool.streakBudget, coverage: c.pool.coverage, streakPaidCop: c.streakPaidCop })),
      catalog: catalogByCurrency(),
      ratesAsOf: RATES_AS_OF,
      bonuses: myBonuses,
      aiEnabled: this.ai.enabled,
    };
  }

  // --- crédito constructor ---------------------------------------------------
  /**
   * Asesor de crédito: cuándo y cómo pedir el microcrédito.
   *
   * Las reglas de `domain/credit-advice.ts` deciden el monto, las cuotas y el momento;
   * la IA solo redacta el texto. Nunca pide el crédito: la persona confirma en la pantalla.
   */
  async creditAdviceFor(userId: string): Promise<CreditAdvice & { source: AiMeta["source"] }> {
    const snap = await this.snapshot(userId);
    const goals = this.state.goals.filter((g) => g.userId === userId);
    const myContribs = this.state.contributions.filter((c) => goals.some((g) => g.id === c.goalId));
    const open = goals.filter((g) => g.status === "activa" && !g.lockedByCreditId);
    const credit = this.state.credits.find((c) => c.userId === userId && c.status === "activa");
    const lastCredit = credit ?? [...this.state.credits].reverse().find((c) => c.userId === userId);
    const insts = lastCredit ? this.state.installments.filter((i) => i.creditId === lastCredit.id) : [];
    const next = nextUnpaid(insts);
    // Los aportes de la alcancía bloqueada del crédito no cuentan para la elegibilidad.
    const forEligibility = myContribs.filter((c) => !goals.find((g) => g.id === c.goalId)?.lockedByCreditId);

    const advice = creditAdvice({
      eligibility: creditEligibility(forEligibility, !!credit),
      avgMonthlyIncome: snap.signals.avgMonthlyIncome,
      monthlyFreeCash: await this.monthlyFreeCash(userId),
      today: this.today(),
      credit: lastCredit
        ? {
            status: lastCredit.status,
            paid: insts.filter((i) => i.paidDate).length,
            installments: lastCredit.installments,
            nextDueDate: next?.dueDate,
            nextAmount: next?.amount,
          }
        : undefined,
      contributionEveryDays: open[0] ? FREQUENCY_DAYS[open[0].frequency] : undefined,
      nextContributionDate: open[0] ? nextExpectedDate(open[0], myContribs) : undefined,
      goalsAtRisk: open.filter((g) => streakOf(this.contribsOf(g.id)) > 0 && g.status !== "activa").map((g) => g.name),
    });

    const { text, meta } = await this.ai.creditAdvice(advice);
    return { ...advice, text, source: meta.source };
  }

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
