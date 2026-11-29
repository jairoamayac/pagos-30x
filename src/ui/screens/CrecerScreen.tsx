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
const BONUS_ICON = { racha: "🔥", premio: "🎟️", grupo: "👥" } as const;
const STATUS_LABEL = { a_tiempo: "A tiempo", tarde: "Tarde", atrasado: "Atrasado", pendiente: "Pendiente", futuro: "" } as const;
const STATUS_BADGE = { a_tiempo: "good", tarde: "warn", atrasado: "bad", pendiente: "neutral", futuro: "neutral" } as const;
const FLAG: Record<string, string> = { CO: "🇨🇴", VE: "🇻🇪", AR: "🇦🇷", BR: "🇧🇷", PE: "🇵🇪", CL: "🇨🇱", MX: "🇲🇽" };
const TIER_ICON = ["", "🥉", "🥈", "🥇"];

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
          <h1>Crecer</h1>
          <div className="sub">Tu ahorro trabaja, tú decides</div>
        </div>
        <span className="badge new">Nuevo</span>
      </header>

      <main className="content">
        <Summary data={data} />
        <Coach data={data} />
        <Streaks data={data} />
        {data.natillera ? <NatilleraCard data={data} /> : <NatilleraEmpty />}
        <Prize data={data} onToggle={() => setSheet(data.prize.optedIn ? "out" : "in")} />
        <Pool data={data} />
        <Received data={data} />
        <Catalog data={data} />
        <p className="tiny footnote">
          Prototipo con datos simulados · reglas {data.rules.version}. Las tasas son públicas y reales al {fmtDate(data.ratesAsOf)}, pero el rendimiento es variable y no garantizado.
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

/** Resumen arriba, como la tarjeta de saldo de Inicio: lo ganado y tres datos rápidos. */
const Summary = ({ data }: { data: Grow }) => {
  const cop = data.bonuses.filter((b) => b.amount.currency === "COP");
  const earned = { amount: cop.reduce((s, b) => s + b.amount.amount, 0), currency: "COP" as const };
  const best = data.streaks.reduce((m, s) => Math.max(m, s.tierIndex), 0);
  const n = data.natillera;
  return (
    <section className="card hero stack" aria-label="Resumen de Crecer">
      <div className="tiny">Ganado por tu constancia</div>
      <div className="amount">+{formatMoney(earned)}</div>
      <div className="stats">
        <a className="stat" href="#rachas"><span aria-hidden="true">{TIER_ICON[best] || "🔥"}</span><strong>{best ? data.rules.streakTiers[best].label.replace("Racha ", "") : "Sin racha"}</strong><span className="tiny">Mejor racha</span></a>
        <a className="stat" href="#premios"><span aria-hidden="true">🎟️</span><strong>{data.prize.optedIn ? data.prize.tickets : "Unirme"}</strong><span className="tiny">{data.prize.optedIn ? "Boletos" : "Sorteo"}</span></a>
        <a className="stat" href="#natillera"><span aria-hidden="true">👥</span><strong>{n ? `${n.completeMonths}/${n.months.length}` : "Crear"}</strong><span className="tiny">Natillera</span></a>
      </div>
    </section>
  );
};

/** Mensajes del coach en carrusel, como los banners de Inicio. */
const Coach = ({ data }: { data: Grow }) =>
  data.nudges.length === 0 ? null : (
    <>
      <div className="sec-head">
        <h2>Para ti</h2>
        <span className="tiny">{data.nudges.some((n) => n.source === "ia") ? "Redactado por IA" : "Tu coach"}</span>
      </div>
      <div className="banners" aria-label="Tu coach de ahorro">
        {data.nudges.map((n, i) => (
          <article key={i} className="banner nudge-card">
            <span className="icon-circle brand" aria-hidden="true"><Icon.agent /></span>
            <span className="grow">
              <strong>{n.title}</strong>
              <span className="tiny">{n.text}</span>
              {n.cta && <a className="see-more chev" href={n.cta.href}>{n.cta.label}</a>}
            </span>
          </article>
        ))}
      </div>
    </>
  );

const Streaks = ({ data }: { data: Grow }) => (
  <>
    <div className="sec-head" id="rachas"><h2>Tus rachas</h2></div>
    {data.streaks.length === 0 ? (
      <div className="group"><div className="group-row"><span className="icon-circle" aria-hidden="true">🔥</span><span className="grow"><strong>Empieza tu racha</strong><span className="tiny">Crea una alcancía: con 4 aportes seguidos a tiempo ganas tasa extra.</span></span></div></div>
    ) : (
      <div className="group">
        {data.streaks.map((s) => (
          <a key={s.goalId} href={`/metas/${s.goalId}`} className="group-row">
            <span className="icon-circle" aria-hidden="true">{TIER_ICON[s.tierIndex] || "🔥"}</span>
            <span className="grow">
              <strong>{s.name}</strong>
              <span className="tiny">{s.streak} aportes seguidos{s.tier.bonusApy > 0 ? ` · +${pct(s.tier.bonusApy)} al año` : ""}</span>
              {s.next && s.status === "activa" && (
                <>
                  <ProgressBar value={s.streak / Math.max(1, s.next.tier.min)} label={`Avance a ${s.next.tier.label}`} />
                  <span className="tiny">{missingText(s.next.missing)} para {s.next.tier.label.toLowerCase()}</span>
                </>
              )}
            </span>
            <span className={`badge ${s.tierIndex > 0 ? "good" : "neutral"}`}>{s.tier.label.replace("Racha ", "")}</span>
          </a>
        ))}
      </div>
    )}
    <div className="tiers" aria-label="Niveles de racha">
      {data.rules.streakTiers.slice(1).map((t, i) => (
        <div key={t.label} className="tier">
          <span aria-hidden="true">{TIER_ICON[i + 1]}</span>
          <strong>+{pct(t.bonusApy)}</strong>
          <span className="tiny">{t.min}+ aportes</span>
        </div>
      ))}
    </div>
  </>
);

const NatilleraCard = ({ data }: { data: Grow }) => {
  const n = data.natillera!;
  const cur = n.current;
  const countries = new Set(n.members.map((m) => m.country)).size;
  return (
    <>
      <div className="sec-head" id="natillera">
        <h2>Natillera</h2>
        <a className="see-more chev" href={`/metas/${n.goalId}`}>Ver</a>
      </div>
      <section className="card stack" aria-label={n.name}>
        <div className="row">
          <span className="row" style={{ justifyContent: "flex-start" }}>
            <span className="icon-circle" aria-hidden="true">👥</span>
            <span className="grow"><strong>{n.name}</strong><span className="tiny">{n.members.length} personas · {countries} países · +{pct(n.groupBonusApy)} por mes completo</span></span>
          </span>
          {n.goalStatus === "cumplida" ? <span className="badge good">Lista</span> : n.goalStatus === "retirada" ? <span className="badge neutral">Recibida</span> : <span className="badge">{fmtDate(n.dueDate)}</span>}
        </div>
        <div className="months" role="img" aria-label={`${n.completeMonths} de ${n.months.length} meses completos`}>
          {n.months.map((m) => (
            <span key={m.m} data-s={m.complete ? "ok" : m.closed ? "miss" : cur?.m === m.m ? "now" : undefined} />
          ))}
        </div>
        <div className="legend tiny" aria-hidden="true">
          <span><i data-s="ok" />Todos a tiempo</span>
          <span><i data-s="miss" />Alguien se atrasó</span>
          <span><i data-s="now" />Mes en curso</span>
        </div>
        <div className="kpis">
          <div><span className="tiny">Meses listos</span><strong>{n.completeMonths} de {n.months.length}</strong></div>
          <div><span className="tiny">Ahorro grupal</span><strong>{formatMoney(n.totalSavedCop)}</strong></div>
          <div><span className="tiny">Tu bono</span><strong className="gain">+{formatMoney(n.userBonus)}</strong></div>
        </div>
      </section>
      {cur && (
        <div className="group" aria-label="Integrantes este mes">
          {n.members.map((m) => {
            const st = cur.statuses.find((s) => s.memberId === m.id)?.status ?? "futuro";
            return (
              <div key={m.id} className="group-row">
                <span className="icon-circle" aria-hidden="true">{FLAG[m.country] ?? m.name.slice(0, 1)}</span>
                <span className="grow"><strong>{m.isUser ? "Tú" : m.name}</strong><span className="tiny">{m.city}{m.isUser ? "" : ` · ${m.relation}`}</span></span>
                {STATUS_LABEL[st] && <span className={`badge ${STATUS_BADGE[st]}`}>{STATUS_LABEL[st]}</span>}
              </div>
            );
          })}
          {n.atRiskCop.amount > 0 && (
            <div className="group-row highlight">
              <span className="grow"><span className="tiny">Si todos cumplen este mes, el grupo gana</span></span>
              <strong>{formatMoney(n.atRiskCop)}</strong>
            </div>
          )}
        </div>
      )}
    </>
  );
};

const NatilleraEmpty = () => (
  <>
    <div className="sec-head" id="natillera"><h2>Natillera</h2></div>
    <div className="group">
      <div className="group-row">
        <span className="icon-circle" aria-hidden="true">👥</span>
        <span className="grow">
          <strong>Ahorra en grupo, estén donde estén</strong>
          <span className="tiny">Cada mes en que todos aportan a tiempo, el grupo gana tasa extra. En la demo, Jairo tiene una con 6 personas en 4 países.</span>
        </span>
      </div>
    </div>
  </>
);

const Prize = ({ data, onToggle }: { data: Grow; onToggle: () => void }) => {
  const p = data.prize;
  return (
    <>
      <div className="sec-head" id="premios">
        <h2>Ahorro con premios</h2>
        {p.optedIn ? <span className="badge good">Participas</span> : <span className="badge neutral">No participas</span>}
      </div>
      <section className="card stack" aria-label="Ahorro con premios">
        <div className="row">
          <div className="stack" style={{ gap: 2 }}>
            <span className="tiny">Premio del próximo sorteo</span>
            <span className="amount sm">{formatMoney(p.pot)}</span>
            <span className="tiny">Sorteo el {fmtDate(p.nextDrawDate)}</span>
          </div>
          <span className="emoji-xl" aria-hidden="true">🎟️</span>
        </div>
        <div className="kpis two">
          <div><span className="tiny">Tus boletos</span><strong>{p.tickets}</strong></div>
          <div><span className="tiny">Tu probabilidad</span><strong>{p.optedIn ? `${(p.odds * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %` : "—"}</strong></div>
        </div>
        <div className="tiny">Un boleto por cada $ 100.000 ahorrados, multiplicado por tu racha. Tu ahorro nunca se arriesga: el premio sale del pozo.</div>
        <button className={`btn ${p.optedIn ? "secondary" : ""}`} onClick={onToggle}>{p.optedIn ? "Dejar de participar" : "Quiero participar"}</button>
      </section>
      {data.draws.length > 0 && (
        <div className="group" aria-label="Sorteos anteriores">
          {data.draws.map((d) => (
            <div key={d.cycle} className="group-row">
              <span className="icon-circle" aria-hidden="true">{d.verified ? <Icon.check /> : "!"}</span>
              <span className="grow">
                <strong>Sorteo {d.cycle} · {fmtDate(d.date)}</strong>
                <span className="tiny">{d.winner} · boleto {d.winningTicket?.toLocaleString("es-CO")} de {d.totalTickets.toLocaleString("es-CO")}</span>
              </span>
              <span className="mv-amt">
                {formatMoney(d.prize)}
                {d.verified ? <span className="badge good">Verificado</span> : <span className="badge bad">No coincide</span>}
              </span>
            </div>
          ))}
          <details className="group-row details-row">
            <summary>Cómo se garantiza que es justo</summary>
            <div className="stack tiny">
              <span>Antes del sorteo se publica una huella del número secreto. Al cerrar el ciclo se revela el número y cualquiera puede comprobar que coincide con la huella y que el boleto ganador sale de él. Así nadie puede cambiar el resultado después.</span>
              <span>Huella del sorteo {p.cycle}: <span className="mono">{short(p.commit)}</span></span>
            </div>
          </details>
        </div>
      )}
    </>
  );
};

const Pool = ({ data }: { data: Grow }) => {
  const p = data.pool;
  return (
    <>
      <div className="sec-head" id="pozo">
        <h2>Pozo de constancia</h2>
        <span className="tiny">Ciclo {p.cycle}</span>
      </div>
      <section className="card stack" aria-label="Pozo de constancia">
        <div className="row">
          <div className="stack" style={{ gap: 2 }}>
            <span className="tiny">Entra este ciclo</span>
            <span className="amount sm">{formatMoney(p.inflow)}</span>
          </div>
          <span className="emoji-xl" aria-hidden="true">🏺</span>
        </div>
        <div className="split" role="img" aria-label={`${Math.round(data.rules.poolSplit.streak * 100)} % para bonos de racha y ${Math.round(data.rules.poolSplit.prize * 100)} % para el sorteo`}>
          <span style={{ flex: data.rules.poolSplit.streak }} />
          <span style={{ flex: data.rules.poolSplit.prize }} />
        </div>
        <div className="kpis two">
          <div><span className="tiny"><i className="sw a" />{Math.round(data.rules.poolSplit.streak * 100)} % bonos de racha</span><strong>{formatMoney(p.streakBudget)}</strong></div>
          <div><span className="tiny"><i className="sw b" />{Math.round(data.rules.poolSplit.prize * 100)} % sorteo</span><strong>{formatMoney(p.prizePot)}</strong></div>
        </div>
        <div className="tiny">Quien retira antes de tiempo recupera todo su capital; solo su rendimiento entra al pozo. belo no pone plata.</div>
      </section>
      <div className="group" aria-label="De dónde sale el pozo">
        <div className="group-row"><span className="grow"><span>Rendimiento de retiros anticipados</span></span><strong>{formatMoney(p.forfeits)}</strong></div>
        <div className="group-row"><span className="grow"><span>Aportes voluntarios</span></span><strong>{formatMoney(p.donations)}</strong></div>
        <div className="group-row"><span className="grow"><span>Bonos de racha cubiertos</span></span><strong>{Math.round(p.coverage * 100)} %</strong></div>
      </div>
    </>
  );
};

const Received = ({ data }: { data: Grow }) =>
  data.bonuses.length === 0 ? null : (
    <>
      <div className="sec-head" id="recibido" style={{ scrollMarginTop: 16 }}><h2>Lo que has recibido</h2></div>
      <div className="group">
        {data.bonuses.map((b) => (
          <div key={b.id} className="group-row">
            <span className="icon-circle" aria-hidden="true">{BONUS_ICON[b.kind]}</span>
            <span className="grow"><strong>{BONUS_LABEL[b.kind]}</strong><span className="tiny">{b.goalName}</span></span>
            <span className="mv-amt"><span className="gain">+{formatMoney(b.amount)}</span><span className="tiny">{fmtDate(b.date)}</span></span>
          </div>
        ))}
      </div>
    </>
  );

const Catalog = ({ data }: { data: Grow }) => (
  <>
    <div className="sec-head"><h2>Opciones de tu agente</h2></div>
    <div className="group">
      <details className="group-row details-row">
        <summary>Ver tasas que compara</summary>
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
    </div>
  </>
);
