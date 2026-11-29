"use client";

import { AiNote, AppShell, Back, CommitteePanel, ErrorBox, Icon, Loading, ProgressBar, ScoreRing, useDashboard } from "../components";

const PARTS: { key: "history" | "incomeRegularity" | "contributions" | "installments" | "recurring"; label: string; explain?: string }[] = [
  { key: "incomeRegularity", label: "Ingresos constantes", explain: "ingresos" },
  { key: "contributions", label: "Aportes a tus alcancías", explain: "aportes" },
  { key: "installments", label: "Cuotas a tiempo", explain: "cuotas" },
  { key: "recurring", label: "Pagos que nunca fallan", explain: "pagos_recurrentes" },
  { key: "history", label: "Tiempo con belo" },
];

export default function PassportScreen() {
  const { data, error } = useDashboard();
  if (!data) return <AppShell active="/historial"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const { snapshot: snap, breakdown, weights } = data;
  const alert = data.explanations.find((e) => e.key === "alerta");

  return (
    <AppShell active="/historial" today={data.today}>
      <Back />
      <header className="top"><h1>Mi pasaporte</h1></header>
      <main className="content">
        <section className="card row">
          <div className="stack" style={{ gap: 4 }}>
            <div className="tiny">Nivel</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{data.levelLabel}</div>
            <div className="muted">{snap.signals.monthsOfHistory} meses de historial</div>
          </div>
          <ScoreRing score={snap.score} label={data.levelLabel} />
        </section>

        {alert && (
          <div className="alert" role="status">
            {alert.text} <a href="/apelar" style={{ textDecoration: "underline", fontWeight: 600 }}>¿Fue un pago real? Apelar</a>
          </div>
        )}

        <section className="card stack">
          <div className="row">
            <div className="row" style={{ justifyContent: "flex-start" }}><Icon.users /><h2 style={{ margin: 0 }}>Comité de IA</h2></div>
            <a className="btn secondary small" href="/comite">{data.committee ? "Ver detalle" : "Pedir opinión"}</a>
          </div>
          {data.committee ? <CommitteePanel opinion={data.committee} compact /> : <p className="muted" style={{ margin: 0 }}>Tres jurados de IA revisan tu historial por separado y te dan su opinión, con razones.</p>}
        </section>

        <section className="card stack">
          <h2>Qué suma a tu puntaje</h2>
          {PARTS.map((p) => {
            const got = Math.round(breakdown.parts[p.key]);
            const max = weights[p.key];
            const exp = data.explanations.find((e) => e.key === p.explain);
            return (
              <div key={p.key} className="stack" style={{ gap: 6 }}>
                <div className="row"><strong style={{ fontSize: 15 }}>{p.label}</strong><span className="tiny">{got} de {max}</span></div>
                <ProgressBar value={got / max} label={p.label} />
                {exp && <div className="tiny">{exp.text}</div>}
              </div>
            );
          })}
        </section>

        <AiNote>
          {snap.score < 60
            ? "Lo que más te sube el puntaje ahora: cumplir tus aportes a tiempo y, cuando se habilite, tu primer crédito constructor."
            : "Vas muy bien. Si compartes tu extracto con un banco, verá estos mismos datos, firmados por belo."}
        </AiNote>

        <section className="card stack">
          <h2>Cómo se calcula</h2>
          <p className="muted" style={{ margin: 0 }}>Es una fórmula pública (versión {snap.formulaVersion}): la IA solo la explica, no la decide. Los ingresos que entran y salen de vuelta a la misma persona en pocos días no cuentan.</p>
          <a className="btn" href="/compartir">Compartir con un banco</a>
        </section>
      </main>
    </AppShell>
  );
}
