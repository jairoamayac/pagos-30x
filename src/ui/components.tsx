"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type Dashboard } from "./api";

// --- datos -------------------------------------------------------------------

export const useDashboard = () => {
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState<string>();
  const reload = useCallback(async () => {
    try {
      setData(await api.dashboard());
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    reload();
    const onChange = () => reload();
    window.addEventListener("demo:changed", onChange);
    return () => window.removeEventListener("demo:changed", onChange);
  }, [reload]);
  return { data, error, reload };
};

export const notifyChanged = () => window.dispatchEvent(new Event("demo:changed"));

/** Tasa anual como "14,24 %". */
export const pct = (apy: number) => (apy * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 }) + " %";

export const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso.slice(0, 10) + "T12:00:00Z"));

// --- íconos (SVG en línea, sin dependencias) -------------------------------------

const I = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const Icon = {
  home: () => <I d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  goal: () => <I d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />,
  credit: () => <I d="M3 6h18v12H3zM3 10h18M7 15h4" />,
  passport: () => <I d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm6 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-3 3h6" />,
  back: () => <I d="M15 18l-6-6 6-6" size={20} />,
  spark: () => <I d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" size={18} />,
  check: () => <I d="M5 12l5 5L20 7" size={18} />,
  x: () => <I d="M6 6l12 12M18 6 6 18" size={18} />,
  share: () => <I d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" size={20} />,
  shield: () => <I d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" size={20} />,
};

// --- marco de la app -------------------------------------------------------------

const NAV = [
  { href: "/", label: "Inicio", icon: Icon.home },
  { href: "/metas/nueva", label: "Alcancías", icon: Icon.goal },
  { href: "/credito", label: "Crédito", icon: Icon.credit },
  { href: "/historial", label: "Pasaporte", icon: Icon.passport },
];

export const AppShell = ({ children, active, today }: { children: ReactNode; active: string; today?: string }) => {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      notifyChanged();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app">
      <div className="demo-bar" role="region" aria-label="Controles de la demo">
        <span title="Prototipo con datos simulados">Demo · {today ? fmtDate(today) : ""}</span>
        <span style={{ display: "flex", gap: 6, flex: "none" }}>
          <button disabled={busy} onClick={() => run(() => api.advance(7))}>+1 sem</button>
          <button disabled={busy} onClick={() => run(() => api.advance(28))}>+4 sem</button>
          <button disabled={busy} onClick={() => run(async () => { await api.reset(); window.location.assign("/"); })}>Reiniciar</button>
        </span>
      </div>
      {children}
      <nav className="nav" aria-label="Navegación principal">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} aria-current={active === n.href ? "page" : undefined}>
            <n.icon />
            {n.label}
          </a>
        ))}
      </nav>
    </div>
  );
};

export const Back = ({ href = "/", label = "Volver" }: { href?: string; label?: string }) => (
  <a className="back" href={href}>
    <Icon.back /> {label}
  </a>
);

export const Loading = () => (
  <div className="content" aria-busy="true">
    <div className="card"><div className="muted">Cargando…</div></div>
  </div>
);

export const ErrorBox = ({ message }: { message?: string }) => (message ? <div className="error" role="alert">{message}</div> : null);

export const ProgressBar = ({ value, label }: { value: number; label: string }) => (
  <div className="bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
    <span style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }} />
  </div>
);

export const ScoreRing = ({ score, label, onDark = false }: { score: number; label: string; onDark?: boolean }) => {
  const r = 42, c = 2 * Math.PI * r;
  return (
    <div className="ring" role="img" aria-label={`Puntaje ${score} de 100, nivel ${label}`}>
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
        <circle cx="48" cy="48" r={r} fill="none" stroke={onDark ? "var(--accent)" : "var(--brand)"} strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
      </svg>
      <div className="value">
        <div>{score}<small>de 100</small></div>
      </div>
    </div>
  );
};

export const AiNote = ({ children, source }: { children: ReactNode; source?: "ia" | "plantilla" }) => (
  <div className="ai-note">
    <span className="spark"><Icon.spark /></span>
    <div>
      {children}
      {source && <div className="tiny" style={{ marginTop: 4 }}>{source === "ia" ? "Explicado por IA" : "Explicación automática"}</div>}
    </div>
  </div>
);

/** Toda acción con plata o datos pasa por aquí: resumen + confirmar. */
export const ConfirmSheet = ({
  title, rows, confirmLabel, onConfirm, onCancel, note,
}: { title: string; rows: [string, string][]; confirmLabel: string; onConfirm: () => Promise<void>; onCancel: () => void; note?: string }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={title} onClick={onCancel}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <dl>
          {rows.map(([k, v]) => (
            <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>
          ))}
        </dl>
        {note && <div className="muted">{note}</div>}
        <ErrorBox message={error} />
        <button className="btn" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await onConfirm(); } catch (e) { setError((e as Error).message); setBusy(false); }
        }}>{busy ? "Procesando…" : confirmLabel}</button>
        <button className="btn ghost" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
};
