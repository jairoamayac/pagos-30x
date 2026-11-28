"use client";

import { useState } from "react";
import { api } from "../api";
import { AppShell, Back, ConfirmSheet, ErrorBox, fmtDate, Loading, notifyChanged, useDashboard } from "../components";

const LABEL: Record<string, string> = { ingresos: "Ingresos", aportes: "Aportes", cuotas: "Cuotas", pagos_recurrentes: "Pagos recurrentes", paises: "Países" };

export default function PermissionsScreen() {
  const { data, error } = useDashboard();
  const [revoking, setRevoking] = useState<string>();
  if (!data) return <AppShell active="/historial"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const list = [...data.attestations].reverse();

  return (
    <AppShell active="/historial" today={data.today}>
      <Back />
      <header className="top"><h1>Mis permisos</h1></header>
      <main className="content">
        {list.length === 0 && (
          <section className="card stack">
            <p className="muted" style={{ margin: 0 }}>Todavía no has compartido tu historial con nadie.</p>
            <a className="btn" href="/compartir">Compartir con un banco</a>
          </section>
        )}
        {list.map((a) => {
          const expired = a.expiresAt.slice(0, 10) < data.today;
          return (
            <section key={a.id} className="card stack">
              <div className="row">
                <strong>Extracto del {fmtDate(a.createdAt)}</strong>
                {a.revoked ? <span className="badge bad">Revocado</span> : expired ? <span className="badge neutral">Vencido</span> : <span className="badge good">Activo</span>}
              </div>
              <div className="tiny">{a.shared.map((s) => LABEL[s]).join(" · ")}</div>
              <div className="row tiny">
                <span>Vence el {fmtDate(a.expiresAt)}</span>
                <span>Consultado {a.views} {a.views === 1 ? "vez" : "veces"}</span>
              </div>
              {!a.revoked && !expired && <button className="btn danger" onClick={() => setRevoking(a.id)}>Revocar acceso</button>}
            </section>
          );
        })}
      </main>
      {revoking && (
        <ConfirmSheet
          title="¿Revocar este extracto?"
          rows={[["Efecto", "El banco verá “Revocado”"], ["Se puede deshacer", "No"]]}
          confirmLabel="Revocar"
          onCancel={() => setRevoking(undefined)}
          onConfirm={async () => { await api.revoke(revoking); setRevoking(undefined); notifyChanged(); }}
        />
      )}
    </AppShell>
  );
}
