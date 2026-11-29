"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { formatMoney } from "../../domain/util";
import type { ShareableField } from "../../domain/types";
import { api, type IssuedStatement } from "../api";
import { AppShell, Back, ConfirmSheet, ErrorBox, fmtDate, Loading, notifyChanged, useDashboard } from "../components";

const FIELDS: { id: ShareableField; label: string; hint: string }[] = [
  { id: "ingresos", label: "Mis ingresos", hint: "Meses con ingresos y promedio mensual" },
  { id: "aportes", label: "Aportes a alcancías", hint: "Cuántos cumpliste a tiempo" },
  { id: "cuotas", label: "Cuotas de crédito", hint: "Cuántas pagaste a tiempo" },
  { id: "pagos_recurrentes", label: "Pagos recurrentes", hint: "Arriendo y envíos a tu familia" },
  { id: "paises", label: "Países", hint: "Dónde tienes movimientos" },
  { id: "comite", label: "Opinión del comité de IA", hint: "Los votos y razones de los tres jurados" },
];

const BANKS = [
  { id: "CO-es", country: "CO", language: "es", label: "Banco en Colombia" },
  { id: "PE-es", country: "PE", language: "es", label: "Banco en Perú" },
  { id: "BR-pt", country: "BR", language: "pt", label: "Banco en Brasil (portugués)" },
] as const;

export default function ShareScreen() {
  const { data, error } = useDashboard();
  const [fields, setFields] = useState<ShareableField[]>(["ingresos", "aportes", "cuotas"]);
  const [days, setDays] = useState(30);
  const [bank, setBank] = useState<(typeof BANKS)[number]["id"]>("CO-es");
  const [confirming, setConfirming] = useState(false);
  const [issued, setIssued] = useState<IssuedStatement>();
  const [qr, setQr] = useState<string>();

  const link = issued ? `${typeof window !== "undefined" ? window.location.origin : ""}/verificar/${issued.id}` : "";
  useEffect(() => {
    if (link) QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(undefined));
  }, [link]);

  if (!data) return <AppShell active="/historial"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const s = data.snapshot.signals;
  const toggle = (f: ShareableField) => setFields((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]));
  const b = BANKS.find((x) => x.id === bank)!;
  const sendFields = fields.filter((f) => f !== "comite" || data.committee);

  if (issued) {
    return (
      <AppShell active="/historial" today={data.today}>
        <Back />
        <header className="top"><h1>Tu extracto está listo</h1></header>
        <main className="content">
          <section className="card stack" style={{ justifyItems: "center", textAlign: "center" }}>
            <span className="badge good">Firmado por belo</span>
            {qr ? <img src={qr} alt="Código QR para verificar el extracto" width={220} height={220} /> : <div className="muted">Generando QR…</div>}
            <p className="muted" style={{ margin: 0 }}>Muéstrale este código al banco. Puede verificarlo hasta el {fmtDate(issued.expiresAt)} y tú puedes revocarlo antes.</p>
            <a className="btn" href={`/verificar/${issued.id}`} target="_blank" rel="noopener">Abrir como lo ve el banco</a>
            <button className="btn secondary" onClick={() => navigator.clipboard?.writeText(link)}>Copiar enlace</button>
            <a className="btn ghost" href="/permisos">Ver mis permisos</a>
          </section>
        </main>
      </AppShell>
    );
  }

  return (
    <AppShell active="/historial" today={data.today}>
      <Back />
      <header className="top"><h1>Compartir con un banco</h1></header>
      <main className="content">
        <section className="card stack">
          <h2>¿Qué quieres compartir?</h2>
          {FIELDS.filter((f) => f.id !== "comite" || data.committee).map((f) => (
            <label key={f.id} className="toggle">
              <span><strong style={{ fontSize: 15 }}>{f.label}</strong><br /><span className="tiny" id={`hint-${f.id}`}>{f.hint}</span></span>
              <input
                type="checkbox"
                role="switch"
                aria-label={`Compartir ${f.label.toLowerCase()}`}
                aria-describedby={`hint-${f.id}`}
                checked={fields.includes(f.id)}
                onChange={() => toggle(f.id)}
              />
            </label>
          ))}
        </section>

        <section className="card stack">
          <div className="field">
            <label htmlFor="bank">¿A qué banco?</label>
            <select id="bank" value={bank} onChange={(e) => setBank(e.target.value as typeof bank)}>
              {BANKS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label>¿Por cuánto tiempo?</label>
            <div className="segmented" role="group" aria-label="Vigencia">
              {[7, 30, 90].map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d} días</button>)}
            </div>
          </div>
        </section>

        <section className="card stack">
          <h2>Lo que verá el banco</h2>
          <div className="list">
            <div className="row"><span className="muted">Nivel y puntaje</span><strong>{data.levelLabel} · {data.snapshot.score}/100</strong></div>
            {fields.includes("ingresos") && <div className="row"><span className="muted">Ingreso promedio</span><strong>{formatMoney(s.avgMonthlyIncome)}</strong></div>}
            {fields.includes("aportes") && <div className="row"><span className="muted">Aportes a tiempo</span><strong>{s.contributionsOnTime} de {s.contributionsDue}</strong></div>}
            {fields.includes("cuotas") && <div className="row"><span className="muted">Cuotas a tiempo</span><strong>{s.installmentsOnTime} de {s.installmentsDue}</strong></div>}
            {fields.includes("pagos_recurrentes") && <div className="row"><span className="muted">Meses con pagos recurrentes</span><strong>{s.recurringPaymentsMonths}</strong></div>}
            {fields.includes("paises") && <div className="row"><span className="muted">Países</span><strong>{s.countries.join(", ")}</strong></div>}
            {fields.includes("comite") && data.committee && <div className="row"><span className="muted">Opinión del comité</span><strong>{data.committee.tally.favorable} de 3 a favor</strong></div>}
          </div>
          <div className="tiny">No se comparte el detalle de tus gastos ni a quién le envías plata.</div>
          <button className="btn" disabled={!sendFields.length} onClick={() => setConfirming(true)}>Generar extracto</button>
        </section>
      </main>

      {confirming && (
        <ConfirmSheet
          title="Autorizo compartir"
          rows={[["Datos", `${sendFields.length} tipos`], ["Destino", b.label], ["Vigencia", `${days} días`]]}
          note="belo firma este extracto y registra su huella en una red pública. Ningún dato personal va a esa red. Puedes revocarlo cuando quieras."
          confirmLabel="Autorizar y generar"
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            const r = await api.issue({ fields: sendFields, validDays: days, audience: { bankCountry: b.country, language: b.language } });
            setIssued(r);
            setConfirming(false);
            notifyChanged();
          }}
        />
      )}
    </AppShell>
  );
}
