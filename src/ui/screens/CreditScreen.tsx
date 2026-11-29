"use client";

import { useState } from "react";
import { formatMoney } from "../../domain/util";
import { isOnTime } from "../../domain/goals";
import { api } from "../api";
import { AppShell, Back, CommitteePanel, ConfirmSheet, ErrorBox, fmtDate, Loading, notifyChanged, ProgressBar, useDashboard } from "../components";

export default function CreditScreen() {
  const { data, error } = useDashboard();
  const [amount, setAmount] = useState(500_000);
  const [n, setN] = useState(3);
  const [confirm, setConfirm] = useState<"request" | "pay">();
  if (!data) return <AppShell active="/credito"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;

  const { eligibility: el, creditRules: rules, credit, advice } = data;
  const fee = Math.round(amount * rules.feePct);
  const total = amount + fee;
  const cop = (major: number) => formatMoney({ amount: Math.round(major) * 100, currency: "COP" });
  const maxAmount = Math.floor((data.snapshot.signals.avgMonthlyIncome.amount * 1.5) / 100 / 10_000) * 10_000;

  return (
    <AppShell active="/credito" today={data.today}>
      <Back />
      <header className="top"><h1>Crédito constructor</h1></header>
      <main className="content">
        <section className="card stack">
          <h2>Cómo funciona</h2>
          <ol className="muted" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
            <li>Pides un monto y queda guardado en un ahorro a tu nombre.</li>
            <li>Lo pagas en cuotas pequeñas. Cada cuota a tiempo suma a tu historial.</li>
            <li>Al terminar, el ahorro se libera y es tuyo, con un historial que puedes mostrar a un banco.</li>
          </ol>
        </section>

        {advice && (
          <section className="card stack" aria-label="Tu asesor de crédito">
            <div className="row">
              <h2>Tu asesor</h2>
              <span className="tiny">{advice.source === "ia" ? "Redactado por IA" : "Según las reglas"}</span>
            </div>
            <strong>{advice.title}</strong>
            <p className="muted" style={{ margin: 0 }}>{advice.text}</p>
            {advice.cautions.map((c) => (
              <div key={c} className="tiny" style={{ color: "var(--warn)" }}>⚠ {c}</div>
            ))}
            {advice.recommended && el.eligible && !credit && (
              <button
                className="btn secondary"
                onClick={() => { setAmount(advice.recommended!.principal.amount / 100); setN(advice.recommended!.installments); }}
              >
                Usar lo que me recomienda
              </button>
            )}
            <div className="tiny">
              {advice.recommended
                ? "Es una sugerencia calculada con tus datos. Tú decides el monto y confirmas cada paso."
                : "Calculado con tus datos. La IA solo lo redacta: no decide tu cupo ni mueve tu plata."}
            </div>
          </section>
        )}

        {credit && credit.status === "activa" ? (
          <section className="card stack">
            <div className="row">
              <h2>Tu crédito</h2>
              <span className="badge">{credit.installmentsList.filter((i) => i.paidDate).length} de {credit.installments} cuotas</span>
            </div>
            <ProgressBar value={credit.installmentsList.filter((i) => i.paidDate).length / credit.installments} label="Cuotas pagadas" />
            <div className="list">
              {credit.installmentsList.map((i) => (
                <div key={i.id} className="row">
                  <span>{fmtDate(i.dueDate)}</span>
                  <span className="row" style={{ gap: 8 }}>
                    <strong>{formatMoney(i.amount)}</strong>
                    {i.paidDate ? (isOnTime(i.dueDate, i.paidDate) ? <span className="badge good">Pagada</span> : <span className="badge warn">Pagada tarde</span>) : i.dueDate < data.today ? <span className="badge bad">Vencida</span> : <span className="badge neutral">Pendiente</span>}
                  </span>
                </div>
              ))}
            </div>
            {credit.next && <button className="btn" onClick={() => setConfirm("pay")}>Pagar cuota de {formatMoney(credit.next.amount)}</button>}
          </section>
        ) : credit && credit.status === "pagada" ? (
          <section className="card stack">
            <span className="badge good" style={{ justifySelf: "start" }}>Crédito pagado</span>
            <h2>¡Terminaste tu primer crédito!</h2>
            <p className="muted" style={{ margin: 0 }}>Se liberaron {formatMoney(credit.principal)} a tu ahorro y tu historial ya lo muestra.</p>
            <a className="btn" href="/compartir">Compartir mi historial con un banco</a>
          </section>
        ) : !el.eligible ? (
          <section className="card stack">
            <h2>Aún no está disponible</h2>
            <p className="muted" style={{ margin: 0 }}>{el.reason}. Necesitas {rules.minOnTimeContributions} aportes a tiempo a tus alcancías.</p>
            <ProgressBar value={el.onTime / rules.minOnTimeContributions} label="Aportes a tiempo" />
            <div className="tiny">{el.onTime} de {rules.minOnTimeContributions} aportes a tiempo</div>
            <a className="btn secondary" href={data.goals.length ? "/" : "/metas/nueva"}>{data.goals.length ? "Ver mis alcancías" : "Crear mi primera alcancía"}</a>
          </section>
        ) : (
          <section className="card stack">
            <span className="badge good" style={{ justifySelf: "start" }}>Disponible</span>
            <div className="field">
              <label htmlFor="amount">Monto: {cop(amount)}</label>
              <input id="amount" type="range" min={100_000} max={Math.max(100_000, maxAmount)} step={50_000} value={amount} onChange={(e) => setAmount(Number(e.target.value))} style={{ height: "auto", border: 0, padding: 0, accentColor: "var(--brand)" }} />
              <div className="tiny">Máximo para tu primer crédito: {cop(maxAmount)}</div>
            </div>
            <div className="field">
              <label>Cuotas mensuales</label>
              <div className="segmented" role="group" aria-label="Número de cuotas">
                {[2, 3, 4, 6].map((x) => <button key={x} type="button" aria-pressed={n === x} onClick={() => setN(x)}>{x}</button>)}
              </div>
            </div>
            <div className="list">
              <div className="row"><span className="muted">Cuota</span><strong>{cop(total / n)}</strong></div>
              <div className="row"><span className="muted">Tarifa ({Math.round(rules.feePct * 100)} %)</span><strong>{cop(fee)}</strong></div>
              <div className="row"><span className="muted">Total a pagar</span><strong>{cop(total)}</strong></div>
              <div className="row"><span className="muted">Ahorro que recibes al final</span><strong>{cop(amount)}</strong></div>
            </div>
            <div className="juror stack" style={{ gap: 8 }}>
              {data.committee ? <CommitteePanel opinion={data.committee} compact /> : <div className="muted" style={{ fontSize: 14 }}>Antes de pedirlo puedes ver qué opina el comité de IA sobre tu historial. Es opcional y no cambia tu cupo.</div>}
              <a className="btn ghost small" href="/comite" style={{ justifySelf: "start" }}>{data.committee ? "Ver razones del comité" : "Pedir opinión del comité"}</a>
            </div>
            <button className="btn" onClick={() => setConfirm("request")}>Pedir crédito</button>
          </section>
        )}
      </main>

      {confirm === "request" && (
        <ConfirmSheet
          title="Confirma tu crédito constructor"
          lead={{ label: "Vas a pedir", amount: cop(amount) }}
          rows={[["Monto", cop(amount)], ["Cuotas", `${n} de ${cop(total / n)}`], ["Tarifa", cop(fee)], ["Total a pagar", cop(total)], ["Recibes al final", cop(amount)]]}
          note="El monto queda guardado a tu nombre hasta que termines de pagar. Prototipo con datos simulados."
          confirmLabel="Confirmar crédito"
          onCancel={() => setConfirm(undefined)}
          onConfirm={async () => { await api.requestCredit(amount, n); setConfirm(undefined); notifyChanged(); }}
        />
      )}
      {confirm === "pay" && credit?.next && (
        <ConfirmSheet
          title="Pagar cuota"
          lead={{ label: "Vas a pagar", amount: formatMoney(credit.next.amount) }}
          rows={[["Cuota", formatMoney(credit.next.amount)], ["Vence", fmtDate(credit.next.dueDate)], ["Desde", "Saldo belo"]]}
          confirmLabel="Pagar ahora"
          onCancel={() => setConfirm(undefined)}
          onConfirm={async () => { await api.payInstallment(); setConfirm(undefined); notifyChanged(); }}
        />
      )}
    </AppShell>
  );
}
