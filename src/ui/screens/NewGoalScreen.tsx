"use client";

import { useState } from "react";
import { formatMoney, toMajor } from "../../domain/util";
import type { Frequency, SavingsAsset } from "../../domain/types";
import { GOAL_ASSETS, YIELD_RULES } from "../../domain/yield";
import { api, type Suggestion } from "../api";
import { AiNote, AppShell, Back, ConfirmSheet, ErrorBox, fmtDate, notifyChanged, pct, useDashboard } from "../components";

const FREQS: { id: Frequency; label: string }[] = [
  { id: "semanal", label: "Semanal" },
  { id: "quincenal", label: "Quincenal" },
  { id: "mensual", label: "Mensual" },
];

const ASSET_HINT: Partial<Record<SavingsAsset, string>> = {
  COLt: "Tu ahorro queda en pesos, igual que tu alcancía: no depende del dólar.",
  USDC: "Tu ahorro queda en dólares: te protege de la devaluación, pero su valor en pesos sube y baja con el dólar.",
};

const addMonths = (iso: string, m: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
};

export default function NewGoalScreen() {
  const { data } = useDashboard();
  const [name, setName] = useState("Portátil");
  const [target, setTarget] = useState("2000000");
  const [due, setDue] = useState<string>();
  const [freq, setFreq] = useState<Frequency>("semanal");
  const [asset, setAsset] = useState<SavingsAsset>("COLt");
  const [sug, setSug] = useState<Suggestion>();
  const [contribution, setContribution] = useState("");
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const dueDate = due ?? (data ? addMonths(data.today, 6) : "");
  const targetNum = Number(target.replace(/\D/g, ""));
  const contribNum = Number(contribution.replace(/\D/g, ""));

  const calculate = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const s = await api.suggestGoal({ name, targetMajor: targetNum, dueDate, frequency: freq });
      setSug(s);
      setContribution(String(toMajor(s.suggestion.amount)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell active="/metas/nueva" today={data?.today}>
      <Back />
      <header className="top"><h1>Nueva alcancía</h1></header>
      <main className="content">
        <section className="card stack">
          <div className="field">
            <label htmlFor="name">¿Para qué ahorras?</label>
            <input id="name" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setSug(undefined); }} />
          </div>
          <div className="field">
            <label htmlFor="target">¿Cuánto necesitas? (COP)</label>
            <input id="target" inputMode="numeric" value={Number(targetNum || 0).toLocaleString("es-CO")} onChange={(e) => { setTarget(e.target.value); setSug(undefined); }} />
          </div>
          <div className="field">
            <label htmlFor="due">¿Para cuándo?</label>
            <input id="due" type="date" value={dueDate} min={data?.today} onChange={(e) => { setDue(e.target.value); setSug(undefined); }} />
          </div>
          <div className="field">
            <label>¿Cada cuánto apartas?</label>
            <div className="segmented" role="group" aria-label="Frecuencia">
              {FREQS.map((f) => (
                <button key={f.id} type="button" aria-pressed={freq === f.id} onClick={() => { setFreq(f.id); setSug(undefined); }}>{f.label}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <label id="asset-label">¿Dónde se guarda tu ahorro?</label>
            <div className="group" role="group" aria-labelledby="asset-label">
              {GOAL_ASSETS.map((a) => (
                <button key={a} type="button" className="group-row" aria-pressed={asset === a} onClick={() => setAsset(a)}>
                  <span className="icon-circle" aria-hidden="true">{a === "COLt" ? "🇨🇴" : "💵"}</span>
                  <span className="grow"><strong>{YIELD_RULES.assets[a].label}</strong><span className="tiny">{YIELD_RULES.assets[a].ticker}</span></span>
                  <span className="rate">{pct(YIELD_RULES.assets[a].apy)}</span>
                  <span className="radio" aria-hidden="true" />
                </button>
              ))}
            </div>
            <div className="tiny">{ASSET_HINT[asset]} Rendimiento anual estimado y variable: no está garantizado.</div>
          </div>
          {!sug && <button className="btn" disabled={busy || !name.trim() || !targetNum || !dueDate} onClick={calculate}>{busy ? "Calculando…" : "Calcular mi aporte"}</button>}
          <ErrorBox message={error} />
        </section>

        {sug && (
          <section className="card stack">
            <AiNote source={sug.explanation.meta.source}>{sug.explanation.text}</AiNote>
            <div className="field">
              <label htmlFor="contrib">Aporte {FREQS.find((f) => f.id === freq)!.label.toLowerCase()} (puedes ajustarlo)</label>
              <input id="contrib" inputMode="numeric" value={Number(contribNum || 0).toLocaleString("es-CO")} onChange={(e) => setContribution(e.target.value)} />
            </div>
            <div className="tiny">Te queda libre cerca de {formatMoney(sug.monthlyFreeCash)} al mes, según tus movimientos.</div>
            <button className="btn" disabled={!contribNum} onClick={() => setConfirming(true)}>Programar aportes</button>
          </section>
        )}
      </main>

      {confirming && sug && (
        <ConfirmSheet
          title="Confirma tu alcancía"
          lead={{ label: `Vas a ahorrar para ${name}`, amount: formatMoney({ amount: targetNum * 100, currency: "COP" }) }}
          rows={[
            ["Alcancía", name],
            ["Monto", formatMoney({ amount: targetNum * 100, currency: "COP" })],
            ["Fecha", fmtDate(dueDate)],
            ["Aporte", `${formatMoney({ amount: contribNum * 100, currency: "COP" })} ${FREQS.find((f) => f.id === freq)!.label.toLowerCase()}`],
            ["Se guarda en", `${YIELD_RULES.assets[asset].label} (${YIELD_RULES.assets[asset].ticker})`],
            ["Rendimiento", `${pct(YIELD_RULES.assets[asset].apy)} anual, variable`],
          ]}
          note={`Los aportes se apartan de tu saldo en cada fecha y puedes pausarlos cuando quieras. El rendimiento es variable y no está garantizado${asset === "USDC" ? "; el valor en pesos cambia con el dólar" : ""}. Prototipo con datos simulados.`}
          confirmLabel="Confirmar y programar"
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            const g = await api.createGoal({ name, targetMajor: targetNum, dueDate, frequency: freq, contributionMajor: contribNum, savingsAsset: asset });
            notifyChanged();
            window.location.assign(`/metas/${g.id}`);
          }}
        />
      )}
    </AppShell>
  );
}
