"use client";

import { useState } from "react";
import { formatMoney } from "../../domain/util";
import type { TxCategory } from "../../domain/types";
import { api, type AppealResult } from "../api";
import { AppShell, Back, CommitteePanel, ConfirmSheet, ErrorBox, fmtDate, Loading, notifyChanged, useDashboard } from "../components";

const CATEGORIES: { id: TxCategory; label: string }[] = [
  { id: "ingreso", label: "Fue un pago por mi trabajo" },
  { id: "transferencia_propia", label: "Fue plata mía entre cuentas" },
  { id: "otro", label: "Otra cosa" },
];

const EVIDENCE_HINTS = ["Tengo la factura", "Tengo la cuenta de cobro", "Tengo el chat con el cliente", "Tengo el contrato"];

/** Apelar un movimiento: la persona explica, el comité revisa y propone, la persona confirma. */
export default function AppealScreen() {
  const { data, error } = useDashboard();
  const [txId, setTxId] = useState<string>();
  const [category, setCategory] = useState<TxCategory>("ingreso");
  const [claim, setClaim] = useState("");
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [result, setResult] = useState<AppealResult>();
  const [confirming, setConfirming] = useState(false);

  if (!data) return <AppShell active="/historial"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const tx = data.reviewable.find((t) => t.id === txId) ?? (result ? undefined : data.reviewable[0]);
  const selected = txId ?? tx?.id;

  const submit = async () => {
    if (!selected) return;
    setBusy(true);
    setErr(undefined);
    try {
      setResult(await api.appeal({ txId: selected, proposedCategory: category, claim, evidence }));
      notifyChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const favorable = result.opinion.verdict === "favorable";
    const done = result.status !== "propuesta";
    return (
      <AppShell active="/historial" today={data.today}>
        <Back href="/historial" label="Mi pasaporte" />
        <header className="top"><h1>Respuesta del comité</h1></header>
        <main className="content">
          <section className="card"><CommitteePanel opinion={result.opinion} /></section>
          {done ? (
            <section className="card stack">
              <span className={`badge ${result.status === "aplicada" ? "good" : "neutral"}`} style={{ justifySelf: "start" }}>{result.status === "aplicada" ? "Cambio aplicado" : "Apelación descartada"}</span>
              <p className="muted" style={{ margin: 0 }}>{result.status === "aplicada" ? "Tu puntaje ya se recalculó con las reglas públicas." : "No cambió nada en tu historial."}</p>
              <a className="btn" href="/historial">Ver mi pasaporte</a>
            </section>
          ) : (
            <section className="card stack">
              <h2>{favorable ? "El comité opina a favor" : "El comité no opina a favor"}</h2>
              <p className="muted" style={{ margin: 0 }}>
                {favorable
                  ? "Si confirmas, este movimiento cuenta como lo explicaste y tu puntaje se recalcula con las reglas de siempre."
                  : "No se puede aplicar el cambio. Puedes descartar esta apelación y volver a intentarlo con más evidencia."}
              </p>
              {favorable && <button className="btn" onClick={() => setConfirming(true)}>Aplicar el cambio</button>}
              <button className={favorable ? "btn ghost" : "btn secondary"} onClick={async () => { setResult(await api.resolveAppeal(result.id, false)); notifyChanged(); }}>Descartar</button>
            </section>
          )}
        </main>
        {confirming && (
          <ConfirmSheet
            title="Confirma el cambio"
            rows={[["Nueva categoría", CATEGORIES.find((c) => c.id === result.proposedCategory)?.label ?? result.proposedCategory], ["Opinión del comité", "A favor"]]}
            note="El cambio queda registrado con tu explicación. Si compartes tus ingresos, el banco verá que este ingreso cuenta por una apelación y que lo declaraste tú."
            confirmLabel="Confirmar"
            onCancel={() => setConfirming(false)}
            onConfirm={async () => { setResult(await api.resolveAppeal(result.id, true)); setConfirming(false); notifyChanged(); }}
          />
        )}
      </AppShell>
    );
  }

  return (
    <AppShell active="/historial" today={data.today}>
      <Back href="/historial" label="Mi pasaporte" />
      <header className="top"><h1>Apelar un movimiento</h1></header>
      <main className="content">
        {!data.reviewable.length ? (
          <section className="card stack">
            <h2>Todo cuenta</h2>
            <p className="muted" style={{ margin: 0 }}>No tienes ingresos que hoy queden fuera de tu puntaje.</p>
            <a className="btn" href="/historial">Volver a mi pasaporte</a>
          </section>
        ) : (
          <>
            <section className="card stack">
              <h2>1. Elige el movimiento</h2>
              <div className="list">
                {data.reviewable.map((t) => (
                  <button key={t.id} type="button" className="pick" aria-pressed={selected === t.id} onClick={() => setTxId(t.id)}>
                    <span className="row"><strong>{t.counterparty}</strong><strong>{formatMoney(t.amount)}</strong></span>
                    <span className="row tiny">
                      <span>{fmtDate(t.date)} · {t.description}</span>
                      <span className={`badge ${t.reason === "dio_vueltas" ? "warn" : "neutral"}`}>{t.reason === "dio_vueltas" ? "Salió de vuelta" : "No cuenta"}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="card stack">
              <h2>2. ¿Qué fue?</h2>
              <div className="chips" role="group" aria-label="Qué fue el movimiento">
                {CATEGORIES.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.label}</button>)}
              </div>
              <div className="field">
                <label htmlFor="claim">Cuéntalo con tus palabras</label>
                <textarea id="claim" maxLength={400} value={claim} onChange={(e) => setClaim(e.target.value)} placeholder="Ej.: Dayana es una clienta. Me pagó un logo por Nequi y yo pasé la plata a belo." />
              </div>
            </section>

            <section className="card stack">
              <h2>3. ¿Qué evidencia tienes?</h2>
              <div className="chips" role="group" aria-label="Ideas de evidencia">
                {EVIDENCE_HINTS.map((h) => <button key={h} type="button" className="chip" onClick={() => setEvidence((x) => (x ? `${x}. ${h}` : h))}>{h}</button>)}
              </div>
              <div className="field">
                <label htmlFor="evidence">Describe tu evidencia</label>
                <textarea id="evidence" maxLength={400} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Ej.: Factura electrónica FE-118 del 12 de noviembre a nombre de Dayana Mora." />
              </div>
              <div className="tiny">En la demo describes la evidencia con texto. En producción se adjuntaría el archivo.</div>
              <ErrorBox message={err} />
              <button className="btn" disabled={busy || claim.trim().length < 5} onClick={submit}>{busy ? "El comité está revisando…" : "Enviar al comité"}</button>
            </section>
          </>
        )}
      </main>
    </AppShell>
  );
}
