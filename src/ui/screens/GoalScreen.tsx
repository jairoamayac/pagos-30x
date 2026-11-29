"use client";

import { useState } from "react";
import { formatMoney } from "../../domain/util";
import { isOnTime } from "../../domain/goals";
import { withdrawalTerms } from "../../domain/incentives";
import { NETWORK_LABEL, type MoveCandidate, type Venue } from "../../domain/venues";
import { YIELD_RULES } from "../../domain/yield";
import type { Mandate, RiskTier } from "../../domain/types";
import { api, type Agent, type Dashboard } from "../api";
import { AppShell, Back, ConfirmSheet, ErrorBox, fmtDate, Icon, Loading, notifyChanged, pct, ProgressBar, useDashboard, useResource } from "../components";

type Goal = Dashboard["goals"][number];
type Draft = Omit<Mandate, "approvedAt">;

const RISK_LABEL: Record<RiskTier, string> = { bajo: "Bajo", medio: "Medio", alto: "Alto" };
const RISK_BADGE: Record<RiskTier, string> = { bajo: "good", medio: "warn", alto: "bad" };
const CAND_LABEL = { mejor: "Mejor opción", elegible: "Cumple tus límites", excluida: "No cumple" } as const;
const CAND_BADGE = { mejor: "good", elegible: "neutral", excluida: "warn" } as const;
const BONUS_LABEL = { racha: "Bono de racha", premio: "Premio del sorteo", grupo: "Bono del grupo" } as const;
const CURRENCY_NAME: Record<string, string> = { USD: "dólares", ARS: "pesos argentinos", BRL: "reales", CLP: "pesos chilenos", PEN: "soles", COP: "pesos" };
const DELTAS = [0.0025, 0.005, 0.01];

/** Puntos porcentuales: 0,005 → "0,5 pts". */
const pts = (d: number) => {
  const n = Math.round(d * 10_000) / 100;
  return `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${n === 1 ? "pt" : "pts"}`;
};
const venueLine = (v: Venue) => `${v.label} · ${pct(v.apy)}${v.network !== "belo" && !v.label.includes(NETWORK_LABEL[v.network]) ? ` · red ${NETWORK_LABEL[v.network]}` : ""}`;

type Sheet = { kind: "switch"; cand: MoveCandidate } | { kind: "mandate" } | { kind: "withdraw" };

export default function GoalScreen({ id }: { id: string }) {
  const { data, error } = useDashboard();
  const agentRes = useResource(() => api.agent(id));
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const [sheet, setSheet] = useState<Sheet>();
  const [draft, setDraft] = useState<Draft>();
  if (!data) return <AppShell active="/metas/nueva"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const g = data.goals.find((x) => x.id === id);
  if (!g) return <AppShell active="/metas/nueva" today={data.today}><Back /><div className="content"><div className="error">No encontramos esa alcancía.</div></div></AppShell>;

  const agent = agentRes.data;
  const onTime = g.contributions.filter((c) => isOnTime(c.expectedDate, c.paidDate)).length;
  const retired = g.status === "retirada";
  const showAgent = !!agent && !!g.venue && !g.lockedByCreditId && !retired;

  const toggle = async () => {
    setBusy(true);
    setActionError(undefined);
    try {
      await api.goalStatus(g.id, g.status === "activa" ? "pausada" : "activa");
      notifyChanged();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openMandate = () => {
    if (!agent) return;
    const { maxRisk, minApyDelta, maxSwitchesPer90d } = agent.mandate;
    setDraft({ maxRisk, minApyDelta, maxSwitchesPer90d });
    setSheet({ kind: "mandate" });
  };

  // Vista previa del retiro con la MISMA regla del servidor (domain/incentives): el capital siempre vuelve completo.
  const value = g.savings?.value ?? g.saved;
  const principal = g.savings?.principal ?? g.saved;
  const early = agent?.early ?? (data.today < g.dueDate && g.status !== "cumplida");
  const terms = withdrawalTerms({ value, principal, early });
  const isNatillera = !!agent?.natillera;
  const withdrawLabel = early ? "Retirar antes de tiempo" : isNatillera ? "Recibir mi natillera" : "Retirar mi ahorro";

  return (
    <AppShell active="/metas/nueva" today={data.today}>
      <Back />
      <header className="top">
        <h1>{g.name}</h1>
        <StatusBadge status={g.status} />
      </header>
      <main className="content">
        {retired && g.withdrawn ? (
          <section className="card stack">
            <div className="tiny">Retiraste esta alcancía el {fmtDate(g.withdrawn.date)}</div>
            <div className="big-number">{formatMoney(g.withdrawn.returned)}</div>
            <div className="list">
              <div className="row"><span className="muted">Volvió a tu saldo</span><strong>{formatMoney(g.withdrawn.returned)}</strong></div>
              {g.withdrawn.forfeited.amount > 0 && (
                <div className="row"><span className="muted">Rendimiento que pasó al pozo</span><strong>{formatMoney(g.withdrawn.forfeited)}</strong></div>
              )}
            </div>
            <div className="tiny">Tus aportes a tiempo siguen contando en tu historial.</div>
          </section>
        ) : (
          <ValueCard g={g} />
        )}

        {showAgent && agent && (
          <AgentCard
            g={g}
            agent={agent}
            onSwitch={(cand) => setSheet({ kind: "switch", cand })}
            onMandate={openMandate}
          />
        )}

        {showAgent && agent?.payoffs && g.status !== "cumplida" && <Payoffs agent={agent} dueDate={g.dueDate} />}

        {showAgent && agent?.natillera && (
          <section className="card stack" aria-label={agent.natillera.name}>
            <div className="row">
              <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.people /> {agent.natillera.name}</h2>
              <span className="badge neutral">{agent.natillera.completeMonths} de {agent.natillera.months.length} meses</span>
            </div>
            {agent.natillera.userPending && agent.groupBonus ? (
              <div className="muted">Falta tu aporte de este mes. Si todos cumplen, el grupo gana su bono y tú te llevas {formatMoney(agent.groupBonus)}.</div>
            ) : agent.natillera.pending.length > 0 ? (
              <div className="muted">Ya aportaste este mes. Faltan {agent.natillera.pending.join(", ")}.</div>
            ) : (
              <div className="muted">Todo el grupo está al día este mes.</div>
            )}
            <a className="btn secondary" href="/crecer">Ver el grupo</a>
          </section>
        )}

        {g.bonuses.length > 0 && (
          <section className="card stack">
            <h2>Bonos recibidos</h2>
            <div className="list">
              {g.bonuses.map((b) => (
                <div key={b.id} className="row">
                  <span>{BONUS_LABEL[b.kind]}<span className="tiny"> · {fmtDate(b.date)}</span></span>
                  <strong className="gain">+{formatMoney(b.amount)}</strong>
                </div>
              ))}
            </div>
            <div className="tiny">Salen del pozo de constancia, no de la plata de belo.</div>
          </section>
        )}

        {g.lockedByCreditId ? (
          <section className="card">
            <h2>Ahorro de tu crédito constructor</h2>
            <p className="muted">Esta plata es tuya. Se libera cuando termines de pagar las cuotas. Se guarda sin rendimiento para que esté siempre completa.</p>
          </section>
        ) : !retired && (
          <section className="card stack">
            <div className="row">
              <div>
                <div className="tiny">Aporte programado</div>
                <strong>{formatMoney(g.contribution)} · {g.frequency}</strong>
              </div>
              {g.nextDate && <div className="tiny" style={{ textAlign: "right" }}>Próximo<br /><strong>{fmtDate(g.nextDate)}</strong></div>}
            </div>
            {g.status !== "cumplida" && (
              <button className="btn secondary" disabled={busy} onClick={toggle}>{g.status === "activa" ? "Pausar aportes" : "Reanudar aportes"}</button>
            )}
            <button className={`btn ${early ? "ghost" : ""}`} onClick={() => setSheet({ kind: "withdraw" })}>{withdrawLabel}</button>
            <ErrorBox message={actionError} />
          </section>
        )}

        {!g.lockedByCreditId && (
          <section className="card">
            <div className="row">
              <h2>Aportes</h2>
              <span className="badge good">{onTime} a tiempo</span>
            </div>
            {g.contributions.length === 0 ? (
              <p className="muted">Tu primer aporte será el {g.nextDate ? fmtDate(g.nextDate) : "próximo período"}. Usa “+1 sem” arriba para simular el paso del tiempo.</p>
            ) : (
              <>
                <ContributionList items={g.contributions.slice(-RECENT)} />
                {g.contributions.length > RECENT && (
                  <details style={{ marginTop: 8 }}>
                    <summary>Ver los {g.contributions.length - RECENT} aportes anteriores</summary>
                    <ContributionList items={g.contributions.slice(0, -RECENT)} />
                  </details>
                )}
              </>
            )}
          </section>
        )}
      </main>

      {sheet?.kind === "switch" && agent?.venue && (
        <ConfirmSheet
          title={`Mover a ${sheet.cand.venue.label}`}
          rows={[
            ["De", `${agent.venue.label} · ${pct(agent.venue.apy)}`],
            ["A", `${sheet.cand.venue.label} · ${pct(sheet.cand.venue.apy)}`],
            ["Mejora", `+${pts(sheet.cand.deltaApy)} al año`],
            ["Costo estimado del cambio", formatMoney(sheet.cand.cost)],
            [`Ganancia neta hasta el ${fmtDate(g.dueDate)}`, `+${formatMoney(sheet.cand.net)}`],
          ]}
          note="El agente propone; tú decides. La tasa es variable y no garantizada. Tu racha, tus aportes y tus boletos se mantienen."
          confirmLabel="Sí, mover mi ahorro"
          onCancel={() => setSheet(undefined)}
          onConfirm={async () => {
            await api.switchVenue(g.id, sheet.cand.venue.id);
            setSheet(undefined);
            notifyChanged();
          }}
        />
      )}

      {sheet?.kind === "mandate" && draft && (
        <ConfirmSheet
          title="Límites de tu agente"
          rows={[
            ["Riesgo máximo", RISK_LABEL[draft.maxRisk]],
            ["Proponer solo si la tasa mejora al menos", pts(draft.minApyDelta)],
            ["Cambios permitidos cada 90 días", String(draft.maxSwitchesPer90d)],
          ]}
          note="Estos límites filtran lo que el agente puede proponerte. Cada cambio igual te pide confirmación."
          confirmLabel="Aprobar límites"
          onCancel={() => setSheet(undefined)}
          onConfirm={async () => {
            await api.mandate(g.id, draft);
            setSheet(undefined);
            notifyChanged();
          }}
        >
          <div className="stack">
            <Segment label="Riesgo máximo" options={(["bajo", "medio", "alto"] as const).map((r) => [r, RISK_LABEL[r]])} value={draft.maxRisk} onChange={(maxRisk) => setDraft({ ...draft, maxRisk })} />
            <Segment label="Mejora mínima de tasa" options={DELTAS.map((d) => [d, pts(d)])} value={draft.minApyDelta} onChange={(minApyDelta) => setDraft({ ...draft, minApyDelta })} />
            <Segment label="Cambios cada 90 días" options={[0, 1, 2, 3].map((n) => [n, String(n)])} value={draft.maxSwitchesPer90d} onChange={(maxSwitchesPer90d) => setDraft({ ...draft, maxSwitchesPer90d })} />
          </div>
        </ConfirmSheet>
      )}

      {sheet?.kind === "withdraw" && (
        <ConfirmSheet
          title={withdrawLabel}
          rows={[
            ["Recibes", formatMoney(terms.returned)],
            ...(terms.forfeited.amount > 0 ? [["Pasa al pozo de constancia", formatMoney(terms.forfeited)] as [string, string]] : []),
            ["Tu capital", "Vuelve completo"],
          ]}
          note={early
            ? `Como retiras antes del ${fmtDate(g.dueDate)}, el rendimiento pasa al pozo y premia a quien sigue ahorrando.${isNatillera ? " El grupo también deja de contar tu aporte." : ""} Si esperas, te lo llevas todo.`
            : "Cumpliste el plazo: recibes tu capital y todos tus rendimientos."}
          confirmLabel={early ? "Retirar de todas formas" : "Sí, recibir mi plata"}
          cancelLabel={early ? "Seguir ahorrando" : "Cancelar"}
          discourage={early}
          onCancel={() => setSheet(undefined)}
          onConfirm={async () => {
            await api.withdraw(g.id);
            setSheet(undefined);
            notifyChanged();
          }}
        />
      )}
    </AppShell>
  );
}

/** Aportes que se ven sin abrir el detalle (los más recientes). */
const RECENT = 5;

const ContributionList = ({ items }: { items: Goal["contributions"] }) => (
  <div className="list">
    {items.map((c) => (
      <div key={c.id} className="row">
        <span className="nowrap">{fmtDate(c.expectedDate)}</span>
        <span className="row" style={{ gap: 8 }}>
          <strong>{formatMoney(c.amount)}</strong>
          {isOnTime(c.expectedDate, c.paidDate) ? <span className="badge good fixed">A tiempo</span> : <span className="badge warn fixed">Tarde</span>}
        </span>
      </div>
    ))}
  </div>
);

const StatusBadge = ({ status }: { status: Goal["status"] }) =>
  status === "cumplida" ? <span className="badge good">Cumplida</span>
  : status === "pausada" ? <span className="badge neutral">Pausada</span>
  : status === "retirada" ? <span className="badge neutral">Retirada</span>
  : <span className="badge">Activa</span>;

const ValueCard = ({ g }: { g: Goal }) => {
  const s = g.savings;
  const asset = s ? YIELD_RULES.assets[s.asset] : undefined;
  // Se muestra el valor en la moneda del activo cuando no es la de la meta (dólares, reales, etc.).
  const foreign = s && s.valueInAsset.currency !== g.target.currency;
  return (
    <section className="card stack">
      <div className="tiny">{s ? "Valor hoy" : "Ahorrado"}</div>
      <div className="big-number">{formatMoney(s ? s.value : g.saved)}</div>
      <ProgressBar value={g.progress} label="Progreso de la alcancía" />
      <div className="row tiny">
        <span>{Math.round(g.progress * 100)} % de {formatMoney(g.target)}</span>
        <span>Para el {fmtDate(g.dueDate)}</span>
      </div>
      {s && asset && (
        <>
          <div className="list">
            <div className="row"><span className="muted">Aportaste</span><strong>{formatMoney(s.principal)}</strong></div>
            <div className="row"><span className="muted">Rendimientos</span><strong className="gain">+{formatMoney(s.earned)}</strong></div>
            {foreign && (
              <div className="row"><span className="muted">En {CURRENCY_NAME[s.valueInAsset.currency] ?? s.valueInAsset.currency}</span><strong>{formatMoney(s.valueInAsset)}</strong></div>
            )}
          </div>
          <div className="tiny">
            En {g.venue?.label ?? asset.label} · {pct(s.apy)} anual estimado, variable y no garantizado.
            {foreign ? ` Su valor en ${CURRENCY_NAME[g.target.currency] ?? g.target.currency} cambia con la tasa de cambio.` : ""}
          </div>
        </>
      )}
    </section>
  );
};

const AgentCard = ({ g, agent, onSwitch, onMandate }: { g: Goal; agent: Agent; onSwitch: (c: MoveCandidate) => void; onMandate: () => void }) => {
  const ev = agent.evaluation;
  const best = ev?.best;
  const m = agent.mandate;
  return (
    <section className="card stack" aria-label="Tu agente de rendimiento">
      <div className="row">
        <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.agent /> Tu agente</h2>
        <span className={`badge ${agent.tier.index > 0 ? "good" : "neutral"}`}><Icon.flame /> {agent.tier.tier.label}</span>
      </div>

      {agent.venue && (
        <div className="list">
          <div className="row">
            <span className="muted">Dónde está hoy</span>
            <span className={`badge ${RISK_BADGE[agent.venue.risk]}`}>Riesgo {RISK_LABEL[agent.venue.risk].toLowerCase()}</span>
          </div>
          <strong>{venueLine(agent.venue)}</strong>
        </div>
      )}

      <div className="tiny">
        {agent.streak} aportes seguidos a tiempo
        {agent.tier.tier.bonusApy > 0 ? `: ganas +${pct(agent.tier.tier.bonusApy)} extra al año` : ""}
        {agent.tier.next && g.status === "activa" ? `. ${agent.tier.next.missing === 1 ? "Te falta 1 aporte" : `Te faltan ${agent.tier.next.missing} aportes`} para ${agent.tier.next.tier.label.toLowerCase()} (+${pct(agent.tier.next.tier.bonusApy)}).` : "."}
      </div>

      {g.status === "cumplida" ? (
        <div className="muted">Cumpliste tu meta. Tu ahorro sigue rindiendo hasta que decidas recibirlo.</div>
      ) : best ? (
        <div className="pick" data-best="true">
          <div className="tiny">El agente propone</div>
          <strong>Mover a {best.venue.label}</strong>
          <div className="row tiny">
            <span>{pct(best.venue.apy)} al año (+{pts(best.deltaApy)})</span>
            <strong className="gain">+{formatMoney(best.net)} neto</strong>
          </div>
          <div className="tiny">{best.reason}</div>
          <button className="btn" onClick={() => onSwitch(best)}>Revisar el cambio</button>
        </div>
      ) : (
        <div className="muted">Tu ahorro ya está en la mejor opción que cumple tus límites. El agente te avisa si aparece algo mejor.</div>
      )}

      {ev && ev.candidates.length > 0 && (
        <details>
          <summary>Opciones que comparó ({ev.candidates.length})</summary>
          <div className="list">
            {ev.candidates.map((c) => (
              <div key={c.venue.id} className="stack" style={{ gap: 4 }}>
                <div className="row">
                  <span>{c.venue.label}</span>
                  <strong>{pct(c.venue.apy)}</strong>
                </div>
                <div className="row tiny">
                  <span>{c.reason}</span>
                  <span className={`badge ${CAND_BADGE[c.status]}`}>{CAND_LABEL[c.status]}</span>
                </div>
                {c.status === "elegible" && (
                  <button className="btn small secondary" style={{ justifySelf: "start" }} onClick={() => onSwitch(c)}>Elegir esta</button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="list">
        <div className="row"><span className="muted">Riesgo máximo</span><strong>{RISK_LABEL[m.maxRisk]}</strong></div>
        <div className="row"><span className="muted">Mejora mínima para proponer</span><strong>{pts(m.minApyDelta)}</strong></div>
        <div className="row"><span className="muted">Cambios en 90 días</span><strong>{agent.switchesLast90d} de {m.maxSwitchesPer90d}</strong></div>
      </div>
      <button className="btn secondary" onClick={onMandate}>{agent.mandateApproved ? "Ajustar límites" : "Revisar y aprobar límites"}</button>
      <div className="tiny">El agente propone; tú decides. Nunca mueve tu plata sin tu confirmación y solo compara opciones en la misma moneda.</div>
    </section>
  );
};

const Payoffs = ({ agent, dueDate }: { agent: Agent; dueDate: string }) => (
  <section className="card stack" aria-label="Qué te conviene">
    <h2>Qué te conviene</h2>
    <div className="muted">Cuánta plata tendrías el {fmtDate(dueDate)} según lo que hagas desde hoy, con rendimiento, racha, premio esperado y bono de grupo.</div>
    {agent.payoffs!.map((p) => (
      <div key={p.strategy} className="payoff" data-best={p.best}>
        <span>{p.label}{p.best && <span className="badge good" style={{ marginLeft: 6 }}>Te conviene</span>}</span>
        <strong>{formatMoney(p.total)}</strong>
        <span className="tiny" style={{ gridColumn: "1 / -1" }}>{p.detail}</span>
      </div>
    ))}
    <div className="tiny">Valores estimados con tasas variables. El premio es un valor esperado, no una promesa.</div>
  </section>
);

function Segment<T extends string | number>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="tiny">{label}</div>
      <div className="segmented" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

