"use client";

import { useState } from "react";
import { formatMoney } from "../../domain/util";
import { isOnTime } from "../../domain/goals";
import { api } from "../api";
import { AppShell, Back, ErrorBox, fmtDate, Loading, notifyChanged, pct, ProgressBar, useDashboard } from "../components";
import { YIELD_RULES } from "../../domain/yield";

export default function GoalScreen({ id }: { id: string }) {
  const { data, error } = useDashboard();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  if (!data) return <AppShell active="/metas/nueva"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const g = data.goals.find((x) => x.id === id);
  if (!g) return <AppShell active="/metas/nueva" today={data.today}><Back /><div className="content"><div className="error">No encontramos esa alcancía.</div></div></AppShell>;

  const onTime = g.contributions.filter((c) => isOnTime(c.expectedDate, c.paidDate)).length;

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

  return (
    <AppShell active="/metas/nueva" today={data.today}>
      <Back />
      <header className="top">
        <h1>{g.name}</h1>
        {g.status === "cumplida" ? <span className="badge good">Cumplida</span> : g.status === "pausada" ? <span className="badge neutral">Pausada</span> : <span className="badge">Activa</span>}
      </header>
      <main className="content">
        <section className="card stack">
          <div className="tiny">{g.savings ? "Valor hoy" : "Ahorrado"}</div>
          <div className="big-number">{formatMoney(g.savings ? g.savings.value : g.saved)}</div>
          <ProgressBar value={g.progress} label="Progreso de la alcancía" />
          <div className="row tiny">
            <span>{Math.round(g.progress * 100)} % de {formatMoney(g.target)}</span>
            <span>Para el {fmtDate(g.dueDate)}</span>
          </div>
          {g.savings && (
            <>
              <div className="list">
                <div className="row"><span className="muted">Aportaste</span><strong>{formatMoney(g.savings.principal)}</strong></div>
                <div className="row"><span className="muted">Rendimientos</span><strong className="gain">+{formatMoney(g.savings.earned)}</strong></div>
                {g.savings.asset === "USDC" && (
                  <div className="row"><span className="muted">En dólares</span><strong>{formatMoney(g.savings.valueInAsset)}</strong></div>
                )}
              </div>
              <div className="tiny">
                En {YIELD_RULES.assets[g.savings.asset].label.toLowerCase()} ({YIELD_RULES.assets[g.savings.asset].ticker}) · {pct(g.savings.apy)} anual estimado, variable y no garantizado.
                {g.savings.asset === "USDC" ? " Su valor en pesos cambia con el dólar." : ""}
              </div>
            </>
          )}
        </section>

        {g.lockedByCreditId ? (
          <section className="card">
            <h2>Ahorro de tu crédito constructor</h2>
            <p className="muted">Esta plata es tuya. Se libera cuando termines de pagar las cuotas. Se guarda sin rendimiento para que esté siempre completa.</p>
          </section>
        ) : (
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
              <div className="list">
                {g.contributions.map((c) => (
                  <div key={c.id} className="row">
                    <span>{fmtDate(c.expectedDate)}</span>
                    <span className="row" style={{ gap: 8 }}>
                      <strong>{formatMoney(c.amount)}</strong>
                      {isOnTime(c.expectedDate, c.paidDate) ? <span className="badge good">A tiempo</span> : <span className="badge warn">Tarde</span>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </AppShell>
  );
}
