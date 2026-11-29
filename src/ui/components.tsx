"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type Committee, type Dashboard, type DemoProfile } from "./api";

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

/** Carga cualquier recurso y lo recarga cuando cambia la demo (reloj, perfil, acciones). */
export const useResource = <T,>(load: () => Promise<T>) => {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  users: () => <I d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" size={20} />,
  shield: () => <I d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" size={20} />,
  grow: () => <I d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  flame: () => <I d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5.5 1-8.5Z" size={18} />,
  ticket: () => <I d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4zM10 6v12" size={18} />,
  people: () => <I d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c0-3 2.5-5.5 6-5.5s6 2.5 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .7 3 2.5 3 5.5" size={18} />,
  agent: () => <I d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" size={18} />,
};

// --- marco de la app -------------------------------------------------------------

/** Íconos de línea de la barra inferior, con el mismo trazo que la app de belo. */
const NavIcon = {
  home: () => <I d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  money: () => <I d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm2.8-11.6c-.4-.9-1.5-1.4-2.8-1.4-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2 2.8.8 2.8 2-1.2 2-2.8 2c-1.3 0-2.4-.5-2.8-1.4M12 6.5v1.5M12 16v1.5" />,
  qr: () => <I size={30} d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z" />,
  cards: () => <I d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM3 10h18M7 15h3" />,
  more: () => <I d="M12 5v14M5 12h14" />,
};

/** Funciones que ya existen en la app de belo y no son parte del prototipo: avisan en vez de navegar. */
export const soon = (name: string) =>
  window.dispatchEvent(new CustomEvent("demo:toast", { detail: `${name} ya existe en la app de belo: este prototipo muestra solo las funciones nuevas.` }));

/** Hoja "Más": lo nuevo del prototipo aparece como baldosas con la etiqueta "Nuevo", junto a lo que belo ya tiene. */
export const NEW_FEATURES = [
  { href: "/historial", label: "Pasaporte financiero", emoji: "🪪" },
  { href: "/credito", label: "Crédito constructor", emoji: "🧱" },
  { href: "/crecer", label: "Crecer", emoji: "🌱" },
  { href: "/compartir", label: "Compartir con un banco", emoji: "🏦" },
  { href: "/metas/nueva", label: "Alcancía con meta", emoji: "🐷" },
  { href: "/permisos", label: "Mis permisos", emoji: "🔐" },
];
const EXISTING = [
  { label: "Depositar", emoji: "📥" },
  { label: "Transferir", emoji: "💸" },
  { label: "Cambiar monedas", emoji: "💱" },
  { label: "Pagar con QR", emoji: "📲" },
  { label: "Recargas", emoji: "📱" },
  { label: "Invita y gana", emoji: "🎁" },
];

const MoreSheet = ({ onClose, run, busy, today }: { onClose: () => void; run: (fn: () => Promise<unknown>) => Promise<void>; busy: boolean; today?: string }) => (
  <div className="scrim" role="dialog" aria-modal="true" aria-label="Más" onClick={onClose}>
    <div className="sheet" onClick={(e) => e.stopPropagation()}>
      <div className="section-label">Nuevo en belo</div>
      <div className="tiles">
        {NEW_FEATURES.map((f) => (
          <a key={f.href} className="tile" href={f.href}>
            <span className="badge new">Nuevo</span>
            <span className="tile-icon" aria-hidden="true">{f.emoji}</span>
            {f.label}
          </a>
        ))}
      </div>
      <div className="section-label">Usar mi plata</div>
      <div className="tiles">
        {EXISTING.map((f) => (
          <button key={f.label} type="button" className="tile" onClick={() => soon(f.label)}>
            <span className="tile-icon" aria-hidden="true">{f.emoji}</span>
            {f.label}
          </button>
        ))}
      </div>
      <div className="section-label">Modo demo · hoy es {today ? fmtDate(today) : ""}</div>
      <div className="tiny">Prototipo con datos simulados. Adelanta el tiempo para ver cómo se cumplen los aportes.</div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn secondary small" style={{ flex: 1 }} disabled={busy} onClick={() => run(() => api.advance(7))}>Pasar 1 semana</button>
        <button className="btn secondary small" style={{ flex: 1 }} disabled={busy} onClick={() => run(() => api.advance(28))}>Pasar 4 semanas</button>
        <button className="btn secondary small" style={{ flex: 1 }} disabled={busy} onClick={() => run(async () => { await api.reset(); window.location.assign("/"); })}>Reiniciar</button>
      </div>
      <button className="btn secondary" onClick={onClose}>Cerrar</button>
    </div>
  </div>
);

const navSection = (active: string) =>
  active === "/" ? "home" : active === "/mi-plata" || active.startsWith("/metas") ? "money" : "more";

export const AppShell = ({ children, active, today }: { children: ReactNode; active: string; today?: string }) => {
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [toast, setToast] = useState<string>();
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => { setToast((e as CustomEvent<string>).detail); clearTimeout(t); t = setTimeout(() => setToast(undefined), 3200); };
    window.addEventListener("demo:toast", on);
    return () => { window.removeEventListener("demo:toast", on); clearTimeout(t); };
  }, []);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      notifyChanged();
    } finally {
      setBusy(false);
    }
  };
  const section = navSection(active);
  return (
    <div className="app">
      {children}
      {toast && <div className="toast" role="status">{toast}</div>}
      <nav className="nav" aria-label="Navegación principal">
        <a href="/" aria-current={section === "home" ? "page" : undefined}><NavIcon.home /><span>Inicio</span></a>
        <a href="/mi-plata" aria-current={section === "money" ? "page" : undefined}><NavIcon.money /><span>Mi plata</span></a>
        <button type="button" className="nav-qr" onClick={() => soon("Pagar con QR")}><span className="qr-ring"><NavIcon.qr /></span><span>Pagar</span></button>
        <button type="button" onClick={() => soon("Tarjetas")}><NavIcon.cards /><span>Tarjetas</span></button>
        <button type="button" aria-current={section === "more" ? "page" : undefined} aria-expanded={more} onClick={() => setMore(true)}><NavIcon.more /><span>Más</span></button>
      </nav>
      {more && <MoreSheet onClose={() => setMore(false)} run={run} busy={busy} today={today} />}
    </div>
  );
};

/** Como en belo: solo el chevron. El destino queda en `aria-label` para lectores de pantalla. */
export const Back = ({ href = "/", label = "Volver" }: { href?: string; label?: string }) => (
  <a className="back" href={href} aria-label={label === "Volver" ? "Volver" : `Volver a ${label}`} title={label}>
    <Icon.back />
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

/** Selector de perfil de la demo: María (guion principal) o Jairo (natillera y ahorro en dólares). */
export const ProfileSwitch = () => {
  const [profile, setProfile] = useState<DemoProfile>();
  useEffect(() => {
    api.profile().then((p) => setProfile(p.profile)).catch(() => setProfile("maria"));
  }, []);
  const choose = async (p: DemoProfile) => {
    if (p === profile) return;
    setProfile(p);
    await api.setProfile(p);
    notifyChanged();
  };
  return (
    <div className="segmented" role="group" aria-label="Perfil de la demo">
      {(["maria", "jairo"] as const).map((p) => (
        <button key={p} aria-pressed={profile === p} onClick={() => choose(p)}>{p === "maria" ? "María" : "Jairo"}</button>
      ))}
    </div>
  );
};

/** Toda acción con plata o datos pasa por aquí: resumen + confirmar. `children` va antes del resumen (por ejemplo, controles). */
export const ConfirmSheet = ({
  title, rows, confirmLabel, onConfirm, onCancel, note, children, cancelLabel = "Cancelar", discourage = false, lead,
}: {
  title: string; rows: [string, string][]; confirmLabel: string; onConfirm: () => Promise<void>; onCancel: () => void; note?: string; children?: ReactNode;
  cancelLabel?: string;
  /** Tarjeta de resumen al estilo belo ("Vas a reservar / $2.000.000"). Opcional. */
  lead?: { label: string; amount: string };
  /** La acción no es la recomendada (por ejemplo, retirar antes de tiempo): cancelar queda como botón principal. */
  discourage?: boolean;
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const confirm = (
    <button className={`btn ${discourage ? "ghost" : ""}`} disabled={busy} onClick={async () => {
      setBusy(true);
      try { await onConfirm(); } catch (e) { setError((e as Error).message); setBusy(false); }
    }}>{busy ? "Procesando…" : confirmLabel}</button>
  );
  const cancel = <button className={`btn ${discourage ? "" : "ghost"}`} onClick={onCancel}>{cancelLabel}</button>;
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={title} onClick={onCancel}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {lead && (
          <div className="summary">
            <span className="lead">{lead.label}</span>
            <span className="amount">{lead.amount}</span>
          </div>
        )}
        {children}
        <dl>
          {rows.map(([k, v]) => (
            <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>
          ))}
        </dl>
        {note && <div className="muted">{note}</div>}
        <ErrorBox message={error} />
        {discourage ? <>{cancel}{confirm}</> : <>{confirm}{cancel}</>}
      </div>
    </div>
  );
};

// --- comité de IA ----------------------------------------------------------------

export const VOTE_LABEL = { favorable: "A favor", con_reservas: "Con reservas", desfavorable: "En contra" } as const;
export const VERDICT_LABEL = { ...VOTE_LABEL, necesita_mas_evidencia: "Necesita más evidencia" } as const;
const voteClass = (v: string) => (v === "favorable" ? "good" : v === "con_reservas" ? "warn" : v === "desfavorable" ? "bad" : "neutral");

/** Tres jurados, sus votos y sus razones. Siempre aclara que es una opinión. */
export const CommitteePanel = ({ opinion, compact = false }: { opinion: Committee; compact?: boolean }) => (
  <div className="stack">
    <div className="row">
      <div className="stack" style={{ gap: 2 }}>
        <div className="tiny">Opinión del comité · {fmtDate(opinion.asOf)}</div>
        <strong style={{ fontSize: 18 }}>{VERDICT_LABEL[opinion.verdict]}</strong>
      </div>
      <span className={`badge ${voteClass(opinion.verdict)}`}>{opinion.tally.favorable} de 3 a favor</span>
    </div>
    <div className="jurors">
      {opinion.jurors.map((j) => (
        <div key={j.lens} className="juror">
          <div className="row">
            <strong style={{ fontSize: 14 }}>{j.title}</strong>
            <span className={`badge ${voteClass(j.vote)}`}>{VOTE_LABEL[j.vote]}</span>
          </div>
          {!compact && <div className="muted" style={{ fontSize: 13 }}>{j.reason}</div>}
          <div className="tiny">{j.source === "ia" ? "Votó la IA" : "Votó la regla de respaldo"}</div>
        </div>
      ))}
    </div>
    <div className="tiny">Es una opinión, no una decisión: el puntaje y el crédito los deciden reglas públicas, y tú confirmas cada cambio.</div>
  </div>
);

/** Camino de 4 pasos: deja claro dónde va la persona y qué sigue. */
export const Journey = ({ steps }: { steps: { label: string; done: boolean; href: string }[] }) => {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="journey" aria-label="Tu camino">
      {steps.map((s, i) => (
        <li key={s.label} className={s.done ? "done" : i === current ? "current" : ""} aria-current={i === current ? "step" : undefined}>
          <a href={s.href}>
            <span className="dot">{s.done ? <Icon.check /> : i + 1}</span>
            <span>{s.label}</span>
          </a>
        </li>
      ))}
    </ol>
  );
};
