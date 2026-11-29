"use client";

import { useState } from "react";
import { formatMoney } from "../../domain/util";
import { NETWORK_LABEL } from "../../domain/venues";
import { api, type Grow } from "../api";
import { AppShell, ConfirmSheet, ErrorBox, fmtDate, Icon, Loading, notifyChanged, pct, ProgressBar, useResource } from "../components";

const RISK_LABEL = { bajo: "Riesgo bajo", medio: "Riesgo medio", alto: "Riesgo alto" } as const;
const RISK_BADGE = { bajo: "good", medio: "warn", alto: "bad" } as const;
const CURRENCY_LABEL: Record<string, string> = { COP: "Pesos colombianos", USD: "Dólares", ARS: "Pesos argentinos", BRL: "Reales", CLP: "Pesos chilenos", PEN: "Soles" };
const BONUS_LABEL = { racha: "Bono de racha", premio: "Premio del sorteo", grupo: "Bono del grupo" } as const;
const STATUS_LABEL = { a_tiempo: "A tiempo", tarde: "Tarde", atrasado: "Atrasado", pendiente: "Pendiente", futuro: "" } as const;
const STATUS_BADGE = { a_tiempo: "good", tarde: "warn", atrasado: "bad", pendiente: "neutral", futuro: "neutral" } as const;

/** Huella corta para mostrar (la completa va en el detalle técnico). */
const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;
const missingText = (n: number) => (n === 1 ? "Te falta 1 aporte" : `Te faltan ${n} aportes`);

export default function CrecerScreen() {
  const { data, error } = useResource(api.grow);
  const [sheet, setSheet] = useState<"in" | "out">();
  if (!data) return <AppShell active="/crecer"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;

  return (
    <AppShell active="/crecer" today={data.today}>
      <header className="top">
        <div>
          <div className="sub">Tu ahorro trabaja, tú decides</div>
          <h1>Crecer</h1>
        </div>
        <span className="badge neutral">Reglas {data.rules.version}</span>
      </header>

      <main className="content">
        <Coach data={data} />
        <Streaks data={data} />
        {data.natillera ? <NatilleraCard data={data} /> : <NatilleraEmpty />}
        <Prize data={data} onToggle={() => setSheet(data.prize.optedIn ? "out" : "in")} />
        <Pool data={data} />
        <Catalog data={data} />
        <p className="tiny" style={{ margin: "0 4px" }}>
          Prototipo con datos simulados. Las tasas son públicas y reales al {fmtDate(data.ratesAsOf)}, pero el rendimiento es variable y no garantizado.
          Los bonos y premios salen del pozo de constancia, nunca de la plata de belo. Un sorteo con premio requiere autorización del regulador de juegos de cada país.
        </p>
      </main>

      {sheet && (
        <ConfirmSheet
          title={sheet === "in" ? "Participar en el sorteo" : "Dejar de participar"}
          rows={sheet === "in"
            ? [["Costo", "Ninguno"], ["Tus boletos hoy", String(data.prize.tickets)], ["Premio del próximo sorteo", formatMoney(data.prize.pot)], ["Sorteo", fmtDate(data.prize.nextDrawDate)]]
            : [["Tus boletos", String(data.prize.tickets)], ["Tu ahorro", "Sigue igual"]]}
          note={sheet === "in"
            ? "Tu ahorro no se arriesga: el premio sale del pozo de constancia. Puedes salirte cuando quieras."
            : "Tu ahorro y tus bonos de racha siguen igual. Solo dejas de recibir boletos."}
          confirmLabel={sheet === "in" ? "Sí, quiero participar" : "Dejar de participar"}
          onCancel={() => setSheet(undefined)}
          onConfirm={async () => {
            await api.prizeOptIn(sheet === "in");
            setSheet(undefined);
            notifyChanged();
          }}
        />
      )}
    </AppShell>
  );
}

const Coach = ({ data }: { data: Grow }) =>
  data.nudges.length === 0 ? null : (
    <section className="card stack" aria-label="Tu coach de ahorro">
      <div className="row">
        <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.agent /> Tu coach</h2>
        <span className="tiny">{data.nudges.some((n) => n.source === "ia") ? "Redactado por IA" : "Mensajes automáticos"}</span>
      </div>
      {data.nudges.map((n, i) => (
        <article key={i} className="nudge">
          <h3>{n.title}</h3>
          <p>{n.text}</p>
          {n.cta && <a className="btn small secondary" href={n.cta.href} style={{ justifySelf: "start" }}>{n.cta.label}</a>}
        </article>
      ))}
      <div className="tiny">Las reglas deciden qué decirte y con qué cifras; la IA solo lo redacta. Ninguna acción se hace sin que la confirmes.</div>
    </section>
  );

const Streaks = ({ data }: { data: Grow }) => (
  <section id="rachas" className="card stack" aria-label="Tus rachas">
    <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.flame /> Tus rachas</h2>
    {data.streaks.length === 0 ? (
      <p className="muted" style={{ margin: 0 }}>Crea una alcancía: cada aporte a tiempo suma a tu racha. Con 4 seguidos ganas tasa extra.</p>
    ) : (
      <div className="list">
        {data.streaks.map((s) => (
          <a key={s.goalId} href={`/metas/${s.goalId}`} className="stack" style={{ gap: 6 }}>
            <div className="row">
              <strong>{s.name}</strong>
              <span className={`badge ${s.tierIndex > 0 ? "good" : "neutral"}`}>{s.tier.label}</span>
            </div>
            <div className="row tiny">
              <span>{s.streak} aportes seguidos a tiempo{s.tier.bonusApy > 0 ? ` · +${pct(s.tier.bonusApy)} al año` : ""}</span>
              {s.next && s.status === "activa" && <span className="nowrap">{missingText(s.next.missing)} para {s.next.tier.label.toLowerCase()}</span>}
            </div>
            {s.next && s.status === "activa" && <ProgressBar value={1 - s.next.missing / Math.max(1, s.next.tier.min - (s.tier.min ?? 0))} label={`Avance a ${s.next.tier.label}`} />}
          </a>
        ))}
      </div>
    )}
    <div className="chip-row">
      {data.rules.streakTiers.slice(1).map((t) => (
        <span key={t.label} className="badge neutral">{t.min}+ aportes: +{pct(t.bonusApy)}</span>
      ))}
    </div>
  </section>
);

const NatilleraCard = ({ data }: { data: Grow }) => {
  const n = data.natillera!;
  const cur = n.current;
  return (
    <section id="natillera" className="card stack" aria-label={n.name}>
      <div className="row">
        <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.people /> {n.name}</h2>
        {n.goalStatus === "cumplida" ? <span className="badge good">Lista</span> : n.goalStatus === "retirada" ? <span className="badge neutral">Recibida</span> : <span className="badge">Hasta el {fmtDate(n.dueDate)}</span>}
      </div>
      <div className="muted">
        {n.members.length} personas en {new Set(n.members.map((m) => m.country)).size} países ahorran juntas. Cada mes en que <strong>todas</strong> aportan a tiempo, el grupo gana {pct(n.groupBonusApy)} extra al año.
      </div>
      <div className="dots" role="img" aria-label={`${n.completeMonths} de ${n.months.length} meses completos`}>
        {n.months.map((m) => (
          <span key={m.m} data-s={m.complete ? "ok" : m.closed ? "miss" : cur?.m === m.m ? "now" : undefined} />
        ))}
      </div>
      <div className="legend tiny" aria-hidden="true">
        <span><i data-s="ok" />Todos a tiempo</span>
        <span><i data-s="miss" />Alguien se atrasó</span>
        <span><i data-s="now" />Mes en curso</span>
      </div>
      <div className="row tiny">
        <span>{n.completeMonths} de {n.months.length} meses con todo el grupo a tiempo</span>
        <span>Ahorro del grupo {formatMoney(n.totalSavedCop)}</span>
      </div>
      {cur && (
        <div className="list">
          {n.members.map((m) => {
            const st = cur.statuses.find((s) => s.memberId === m.id)?.status ?? "futuro";
            return (
              <div key={m.id} className="row">
                <span>
                  <strong>{m.isUser ? "Tú" : m.name}</strong>
                  <span className="tiny"> · {m.city}{m.isUser ? "" : ` · ${m.relation}`}</span>
                </span>
                {STATUS_LABEL[st] && <span className={`badge ${STATUS_BADGE[st]}`}>{STATUS_LABEL[st]}</span>}
              </div>
            );
          })}
        </div>
      )}
      <div className="list">
        <div className="row"><span className="muted">Tu bono por meses completos</span><strong className="gain">+{formatMoney(n.userBonus)}</strong></div>
        {n.atRiskCop.amount > 0 && <div className="row"><span className="muted">El grupo gana este mes si todos cumplen</span><strong>{formatMoney(n.atRiskCop)}</strong></div>}
      </div>
      <a className="btn secondary" href={`/metas/${n.goalId}`}>Ver mi natillera</a>
    </section>
  );
};

const NatilleraEmpty = () => (
  <section id="natillera" className="card stack" aria-label="Natillera digital">
    <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.people /> Natillera digital</h2>
    <div className="muted">Ahorra con tu familia o tus amigos, estén donde estén. Cada mes en que todos aportan a tiempo, el grupo gana tasa extra.</div>
    <div className="tiny">En esta demo, Jairo tiene una natillera con 6 personas en 4 países. Cámbiate a su perfil en Inicio para verla.</div>
  </section>
);

const Prize = ({ data, onToggle }: { data: Grow; onToggle: () => void }) => {
  const p = data.prize;
  return (
    <section id="premios" className="card stack" aria-label="Ahorro con premios">
      <div className="row">
        <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.ticket /> Ahorro con premios</h2>
        {p.optedIn ? <span className="badge good">Participas</span> : <span className="badge neutral">No participas</span>}
      </div>
      <div className="muted">Cada $ 100.000 ahorrados es un boleto, y tu racha los multiplica. Nunca arriesgas tu ahorro: el premio sale del pozo.</div>
      <div className="list">
        <div className="row"><span className="muted">Premio del próximo sorteo</span><strong>{formatMoney(p.pot)}</strong></div>
        <div className="row"><span className="muted">Fecha</span><strong>{fmtDate(p.nextDrawDate)}</strong></div>
        <div className="row"><span className="muted">Tus boletos</span><strong>{p.tickets}</strong></div>
        {p.optedIn && <div className="row"><span className="muted">Tu probabilidad</span><strong>{(p.odds * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %</strong></div>}
      </div>
      <details>
        <summary>Cómo se garantiza que es justo</summary>
        <div className="stack tiny">
          <span>Antes del sorteo se publica una huella del número secreto. Al cerrar el ciclo se revela el número y cualquiera puede comprobar que coincide con la huella y que el boleto ganador sale de él. Así nadie puede cambiar el resultado después.</span>
          <span>Huella del sorteo {p.cycle}: <span className="mono">{short(p.commit)}</span></span>
        </div>
      </details>
      {data.draws.length > 0 && (
        <div className="list">
          {data.draws.map((d) => (
            <div key={d.cycle} className="stack" style={{ gap: 4 }}>
              <div className="row">
                <strong>Sorteo {d.cycle} · {fmtDate(d.date)}</strong>
                {d.verified ? <span className="badge good"><Icon.check /> Verificado</span> : <span className="badge bad">No coincide</span>}
              </div>
              <div className="row tiny">
                <span>Ganó {d.winner} con el boleto {d.winningTicket?.toLocaleString("es-CO")} de {d.totalTickets.toLocaleString("es-CO")}</span>
                <span>{formatMoney(d.prize)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <button className={`btn ${p.optedIn ? "ghost" : ""}`} onClick={onToggle}>{p.optedIn ? "Dejar de participar" : "Quiero participar"}</button>
    </section>
  );
};

const Pool = ({ data }: { data: Grow }) => {
  const p = data.pool;
  return (
    <section id="pozo" className="card stack" aria-label="Pozo de constancia">
      <h2>Pozo de constancia · ciclo {p.cycle}</h2>
      <div className="muted">Quien retira antes de su fecha recupera todo su capital, pero su rendimiento entra al pozo. Ese pozo premia a quien sigue ahorrando. belo no pone plata.</div>
      <div className="list">
        <div className="row"><span className="muted">Rendimiento que dejaron retiros anticipados</span><strong>{formatMoney(p.forfeits)}</strong></div>
        <div className="row"><span className="muted">Aportes voluntarios al pozo</span><strong>{formatMoney(p.donations)}</strong></div>
        <div className="row"><span className="muted">Entra este ciclo</span><strong>{formatMoney(p.inflow)}</strong></div>
        <div className="row"><span className="muted">{Math.round(data.rules.poolSplit.prize * 100)} % para el sorteo</span><strong>{formatMoney(p.prizePot)}</strong></div>
        <div className="row"><span className="muted">{Math.round(data.rules.poolSplit.streak * 100)} % para bonos de racha</span><strong>{formatMoney(p.streakBudget)}</strong></div>
        <div className="row"><span className="muted">Bonos de racha que alcanza a pagar</span><strong>{Math.round(p.coverage * 100)} %</strong></div>
      </div>
      {data.bonuses.length > 0 && (
        <>
          <h3 id="recibido" style={{ scrollMarginTop: 16 }}>Lo que has recibido</h3>
          <div className="list">
            {data.bonuses.map((b) => (
              <div key={b.id} className="row">
                <span>{BONUS_LABEL[b.kind]}<span className="tiny"> · {b.goalName} · <span className="nowrap">{fmtDate(b.date)}</span></span></span>
                <strong className="gain">+{formatMoney(b.amount)}</strong>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
};

const Catalog = ({ data }: { data: Grow }) => (
  <section className="card">
    <details>
      <summary>Opciones que revisa tu agente</summary>
      <div className="stack" style={{ marginTop: 8 }}>
        <div className="tiny">Tasas anuales públicas al {fmtDate(data.ratesAsOf)}. El agente solo compara opciones de la misma moneda y dentro de los límites que tú apruebas.</div>
        {data.catalog.filter((c) => c.venues.length > 0).map((c) => (
          <div key={c.currency} className="stack" style={{ gap: 6 }}>
            <h3>{CURRENCY_LABEL[c.currency] ?? c.currency}</h3>
            <div className="list">
              {c.venues.map((v) => (
                <div key={v.id} className="stack" style={{ gap: 2 }}>
                  <div className="row">
                    <span>{v.label}</span>
                    <strong>{pct(v.apy)}</strong>
                  </div>
                  <div className="row tiny">
                    <span>
                      {v.sourceUrl ? <a href={v.sourceUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{v.source}</a> : v.source}
                      {v.network !== "belo" && !v.label.includes(NETWORK_LABEL[v.network]) ? ` · red ${NETWORK_LABEL[v.network]}` : ""}
                      {v.refOnly ? " · solo referencia" : ""}
                    </span>
                    <span className={`badge ${RISK_BADGE[v.risk]}`}>{RISK_LABEL[v.risk]}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  </section>
);
