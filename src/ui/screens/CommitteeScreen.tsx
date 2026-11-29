"use client";

import { useState } from "react";
import { api } from "../api";
import { AiNote, AppShell, Back, CommitteePanel, ErrorBox, Icon, Loading, notifyChanged, useDashboard } from "../components";

/** El comité de IA revisa el pasaporte: tres jurados, a ciegas, cada uno con su lente. */
export default function CommitteeScreen() {
  const { data, error } = useDashboard();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  if (!data) return <AppShell active="/historial"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const op = data.committee;
  const stale = op && op.asOf !== data.today;

  const ask = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      await api.committee();
      notifyChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell active="/historial" today={data.today}>
      <Back href="/historial" label="Mi pasaporte" />
      <header className="top"><h1>Comité de IA</h1></header>
      <main className="content">
        <section className="card stack">
          <div className="row" style={{ justifyContent: "flex-start" }}><Icon.users /><h2 style={{ margin: 0 }}>Tres miradas a tu historial</h2></div>
          <p className="muted" style={{ margin: 0 }}>
            Tres jurados de IA revisan tu pasaporte por separado, sin ver lo que votan los otros:
          </p>
          <div className="list">
            <div><strong>Constancia</strong><div className="tiny">¿Tus ingresos y aportes llegan con regularidad?</div></div>
            <div><strong>Fraude</strong><div className="tiny">¿Hay ingresos inflados o plata que da vueltas?</div></div>
            <div><strong>Contexto migrante</strong><div className="tiny">¿Envías plata a tu familia o pagas arriendo sin falta? Eso una fórmula tradicional no lo ve.</div></div>
          </div>
          <button className="btn" disabled={busy} onClick={ask}>{busy ? "El comité está revisando…" : op ? "Pedir una nueva opinión" : "Pedir opinión del comité"}</button>
          <ErrorBox message={err} />
        </section>

        {op && (
          <section className="card">
            {stale && <div className="alert" style={{ marginBottom: 12 }}>Esta opinión es de otra fecha. Pide una nueva para que el comité vea tus últimos movimientos.</div>}
            <CommitteePanel opinion={op} />
          </section>
        )}

        {!!data.reviewable.length && (
          <AiNote>
            Hay {data.reviewable.length === 1 ? "un ingreso que no cuenta" : `${data.reviewable.length} ingresos que no cuentan`} en tu puntaje. Si fue un pago real, puedes explicarlo.{" "}
            <a href="/apelar" style={{ textDecoration: "underline" }}>Apelar un movimiento</a>
          </AiNote>
        )}

        {op && (
          <section className="card stack">
            <h2>¿Quieres que el banco lo vea?</h2>
            <p className="muted" style={{ margin: 0 }}>Al compartir tu extracto puedes incluir la opinión del comité. Va firmada por belo junto con tus datos.</p>
            <a className="btn secondary" href="/compartir">Compartir con un banco</a>
          </section>
        )}
      </main>
    </AppShell>
  );
}
