"use client";

import { AppShell, Back, CommitteePanel, ErrorBox, Icon, Loading, ProgressBar, ScoreRing, useDashboard } from "../components";

const PARTS: { key: "history" | "incomeRegularity" | "contributions" | "installments" | "recurring"; label: string; icon: string; explain?: string }[] = [
  { key: "incomeRegularity", label: "Ingresos constantes", icon: "💼", explain: "ingresos" },
  { key: "contributions", label: "Aportes a tus alcancías", icon: "🐷", explain: "aportes" },
  { key: "installments", label: "Cuotas a tiempo", icon: "🧱", explain: "cuotas" },
  { key: "recurring", label: "Pagos que nunca fallan", icon: "🔁", explain: "pagos_recurrentes" },
  { key: "history", label: "Tiempo con belo", icon: "📅" },
];

export default function PassportScreen() {
  const { data, error } = useDashboard();
  if (!data) return <AppShell active="/historial"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const { snapshot: snap, breakdown, weights } = data;
  const alert = data.explanations.find((e) => e.key === "alerta");

  return (
    <AppShell active="/historial" today={data.today}>
      <Back />
      <header className="top">
        <div>
          <h1>Pasaporte financiero</h1>
          <div className="sub">Tu historial, listo para cualquier banco</div>
        </div>
        <span className="badge new">Nuevo</span>
      </header>
      <main className="content">
        <section className="card hero stack" aria-label="Tu puntaje">
          <div className="row">
            <div className="stack" style={{ gap: 2 }}>
              <span className="tiny">Tu nivel</span>
              <span className="amount sm">{data.levelLabel}</span>
              <span className="tiny">{snap.signals.monthsOfHistory} meses de historial</span>
            </div>
            <ScoreRing score={snap.score} label={data.levelLabel} />
          </div>
          <div className="row" style={{ gap: 10 }}>
            <a className="btn small primary" style={{ flex: 1 }} href="/compartir">Compartir</a>
            <a className="btn small secondary" style={{ flex: 1 }} href="/permisos">Mis permisos</a>
          </div>
        </section>

        {alert && (
          <div className="group">
            <a className="group-row" href="/apelar">
              <span className="icon-circle warn" aria-hidden="true">!</span>
              <span className="grow"><strong>Un ingreso no se contó</strong><span className="tiny">{alert.text}</span></span>
              <span className="chev">Apelar</span>
            </a>
          </div>
        )}

        <div className="sec-head">
          <h2>Qué suma a tu puntaje</h2>
          <span className="tiny">{snap.score} de 100</span>
        </div>
        <div className="group">
          {PARTS.map((p) => {
            const got = Math.round(breakdown.parts[p.key]);
            const max = weights[p.key];
            const exp = data.explanations.find((e) => e.key === p.explain);
            return (
              <div key={p.key} className="group-row top-align">
                <span className="icon-circle" aria-hidden="true">{p.icon}</span>
                <span className="grow">
                  <span className="row"><strong>{p.label}</strong><span className="tiny nowrap">{got} de {max}</span></span>
                  <ProgressBar value={got / max} label={p.label} />
                  {exp && <span className="tiny">{exp.text}</span>}
                </span>
              </div>
            );
          })}
        </div>

        <div className="sec-head"><h2>Tu siguiente paso</h2></div>
        <div className="group">
          <a className="group-row" href={snap.score < 60 ? "/metas/nueva" : "/compartir"}>
            <span className="icon-circle brand" aria-hidden="true"><Icon.agent /></span>
            <span className="grow">
              <strong>{snap.score < 60 ? "Cumple tus aportes a tiempo" : "Comparte tu extracto"}</strong>
              <span className="tiny">
                {snap.score < 60
                  ? "Es lo que más te sube el puntaje ahora, y te habilita tu primer crédito constructor."
                  : "El banco verá estos mismos datos, firmados por belo, solo por el tiempo que elijas."}
              </span>
            </span>
            <span className="chev plain" />
          </a>
        </div>

        <div className="sec-head">
          <h2>Comité de IA</h2>
          <a className="see-more chev" href="/comite">{data.committee ? "Ver detalle" : "Pedir opinión"}</a>
        </div>
        {data.committee ? (
          <section className="card"><CommitteePanel opinion={data.committee} compact /></section>
        ) : (
          <div className="group">
            <a className="group-row" href="/comite">
              <span className="icon-circle" aria-hidden="true"><Icon.users /></span>
              <span className="grow"><strong>Tres jurados revisan tu historial</strong><span className="tiny">Cada uno por separado te da su opinión, con razones.</span></span>
              <span className="chev plain" />
            </a>
          </div>
        )}

        <div className="sec-head"><h2>Cómo se calcula</h2></div>
        <div className="group">
          <div className="group-row">
            <span className="icon-circle" aria-hidden="true">📐</span>
            <span className="grow">
              <strong>Fórmula pública</strong>
              <span className="tiny">Versión {snap.formulaVersion}. La IA solo la explica, no la decide. Los ingresos que entran y salen de vuelta a la misma persona en pocos días no cuentan.</span>
            </span>
          </div>
        </div>
        <p className="tiny footnote">Prototipo con datos simulados.</p>
      </main>
    </AppShell>
  );
}
