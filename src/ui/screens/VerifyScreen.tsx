"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "../../domain/util";
import type { SignedStatement } from "../../attestation/signing";
import { api, type Verification } from "../api";
import { fmtDate, Icon } from "../components";

const VERDICT = {
  autentico: { cls: "ok", title: "Auténtico", text: "Emitido por belo, sin modificaciones y vigente." },
  alterado: { cls: "bad", title: "Alterado", text: "El contenido no coincide con lo que firmó belo. No lo uses." },
  vencido: { cls: "gray", title: "Vencido", text: "El permiso que dio la persona ya expiró." },
  revocado: { cls: "gray", title: "Revocado", text: "La persona retiró el permiso para consultar este extracto." },
  no_registrado: { cls: "bad", title: "No registrado", text: "Este extracto no aparece en el registro público." },
} as const;

const COMMITTEE_VERDICT: Record<string, string> = { favorable: "A favor", con_reservas: "Con reservas", desfavorable: "En contra", necesita_mas_evidencia: "Necesita más evidencia" };

const LEVEL: Record<string, string> = { empezando: "Empezando", constante: "Constante", listo_credito: "Listo para crédito", historial_solido: "Historial sólido" };

/** Portal del analista del banco. Otra estética a propósito: no es la app de la persona. */
export default function VerifyScreen({ id }: { id: string }) {
  const [doc, setDoc] = useState<SignedStatement>();
  const [res, setRes] = useState<Verification>();
  const [tampered, setTampered] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.getStatement(id)
      .then(async (d) => { setDoc(d); setRes(await api.verify(d)); })
      .catch((e) => setError((e as Error).message));
  }, [id]);

  const tamper = async () => {
    if (!doc) return;
    const copy: SignedStatement = JSON.parse(JSON.stringify(doc));
    if (copy.statement.data.ingresos) copy.statement.data.ingresos.avgMonthlyIncome.amount *= 3;
    else copy.statement.score = Math.min(100, copy.statement.score + 30);
    setTampered(true);
    setRes(await api.verify(copy));
  };
  const restore = async () => {
    if (!doc) return;
    setTampered(false);
    setRes(await api.verify(doc));
  };

  const v = res ? VERDICT[res.status] : undefined;
  const st = res?.statement;
  const d = st?.data;

  return (
    <div className="bank">
      <div className="bank-top">
        <strong>Banco Ejemplo · Análisis de crédito</strong>
        <span style={{ opacity: 0.7 }}>Verificador de extractos belo</span>
      </div>
      <main className="bank-main">
        {error && <div className="error" role="alert">{error}</div>}
        {!res && !error && <div className="card">Verificando…</div>}
        {res && v && st && d && (
          <>
            <section className={`verdict ${v.cls}`} role="status">
              {v.cls === "ok" ? <Icon.check /> : <Icon.x />}
              <div>
                <div className="title">{v.title}</div>
                <div>{v.text}</div>
              </div>
            </section>

            <div className="grid2">
              <section className="card stack">
                <h2>Resumen</h2>
                {res.summary ? (
                  <>
                    <p style={{ margin: 0 }}>{res.summary.text}</p>
                    <div className="tiny">{res.summary.meta.source === "ia" ? "Redactado por IA a partir de los datos firmados" : "Resumen automático a partir de los datos firmados"}. No es una recomendación de crédito.</div>
                  </>
                ) : (
                  <p style={{ margin: 0 }}>No se genera resumen de un extracto que no es auténtico.</p>
                )}
              </section>
              <section className="card stack">
                <h2>Comprobaciones</h2>
                <ul className="checks">
                  {res.checks.map((c) => (
                    <li key={c.label} style={{ color: c.ok ? "var(--good)" : "var(--bad)" }}>
                      {c.ok ? <Icon.check /> : <Icon.x />} <span style={{ color: "#111827" }}>{c.label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="card stack">
              <h2>Datos compartidos</h2>
              {res.status !== "autentico" && <div className="error">Estos datos no están respaldados por belo. No los uses para decidir.</div>}
              <table className="data">
                <tbody>
                  <tr><td>Titular</td><td>{st.subject.belotag} · reside en {st.subject.residenceCountry}</td></tr>
                  <tr><td>Nivel y puntaje</td><td>{LEVEL[st.level]} · {st.score}/100</td></tr>
                  <tr><td>Meses de historial</td><td>{st.monthsOfHistory}</td></tr>
                  {d.ingresos && <tr><td>Ingreso mensual promedio</td><td>{formatMoney(d.ingresos.avgMonthlyIncome)}</td></tr>}
                  {d.ingresos && <tr><td>Meses con ingresos</td><td>{d.ingresos.incomeMonths}</td></tr>}
                  {d.ingresos && (
                    <tr>
                      <td>
                        Ingresos reconocidos por apelación
                        {d.ingresos.fromAppeals.count > 0 && <div className="tiny">Declarados por la persona y revisados por el comité de IA. belo no los verificó con un tercero.</div>}
                      </td>
                      <td>{d.ingresos.fromAppeals.count > 0 ? `${d.ingresos.fromAppeals.count} · ${formatMoney(d.ingresos.fromAppeals.total)}` : "Ninguno"}</td>
                    </tr>
                  )}
                  {d.aportes && <tr><td>Aportes de ahorro a tiempo</td><td>{d.aportes.onTime} de {d.aportes.due}</td></tr>}
                  {d.cuotas && <tr><td>Cuotas a tiempo</td><td>{d.cuotas.onTime} de {d.cuotas.due}</td></tr>}
                  {d.pagos_recurrentes && <tr><td>Meses con pagos recurrentes</td><td>{d.pagos_recurrentes.months}</td></tr>}
                  {d.paises && <tr><td>Países con movimientos</td><td>{d.paises.countries.join(", ")}</td></tr>}
                  <tr><td>Emitido</td><td>{fmtDate(st.issuedAt)} · vence {fmtDate(st.expiresAt)}</td></tr>
                  <tr><td>Fórmula</td><td>{st.formulaVersion}</td></tr>
                </tbody>
              </table>
            </section>

            {d.comite && (
              <section className="card stack">
                <h2>Opinión del comité de IA</h2>
                <p style={{ margin: 0 }}>
                  <strong>{COMMITTEE_VERDICT[d.comite.verdict] ?? d.comite.verdict}</strong> · {d.comite.tally.favorable} a favor, {d.comite.tally.con_reservas} con reservas, {d.comite.tally.desfavorable} en contra ({fmtDate(d.comite.asOf)})
                </p>
                <table className="data">
                  <tbody>
                    {d.comite.jurors.map((j) => <tr key={j.title}><td>{j.title} · {COMMITTEE_VERDICT[j.vote] ?? j.vote}</td><td>{j.reason}</td></tr>)}
                  </tbody>
                </table>
                <div className="tiny">Tres jurados de IA votaron a ciegas sobre los datos de belo. Va firmado junto con el extracto. Es una opinión, no una recomendación de crédito.</div>
              </section>
            )}

            <section className="card stack">
              <div className="row">
                <h2>Prueba de integridad</h2>
                {tampered ? <button className="btn secondary small" onClick={restore}>Volver al original</button> : <button className="btn danger small" onClick={tamper}>Simular que alguien edita un número</button>}
              </div>
              <div className="mono">Huella (SHA-256): {doc?.digest}</div>
              <div className="mono">Registro: {res.anchorRef ?? "—"} · red {res.network}</div>
              {res.explorerUrl && (
                <a className="mono" href={res.explorerUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>
                  Comprobarlo en el explorador público de la red ↗
                </a>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
