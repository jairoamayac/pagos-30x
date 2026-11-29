"use client";

import { formatMoney } from "../../domain/util";
import { useEffect, useRef, useState } from "react";
import { AppShell, ErrorBox, fmtDate, Icon, Journey, Loading, NEW_FEATURES, ProfileSwitch, ProgressBar, ScoreRing, soon, useDashboard } from "../components";

const BANNERS = [
  { emoji: "🪪", title: "Nuevo: tu Pasaporte financiero", text: "Tu historial en belo, verificable por cualquier banco.", href: "/historial" },
  { emoji: "🧱", title: "Tu ahorro se vuelve crédito", text: "Con 8 aportes a tiempo pides tu primer crédito.", href: "/credito" },
  { emoji: "🌱", title: "Natillera y rachas", text: "Ahorra con tu gente y gana tasa extra por constancia.", href: "/crecer" },
  { emoji: "🏦", title: "Compártelo con un banco", text: "Tú eliges qué datos y por cuánto tiempo.", href: "/compartir" },
];

const Arrow = ({ d }: { d: string }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

function Banners() {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      const el = ref.current; if (!el) return;
      const next = (Math.round(el.scrollLeft / (el.firstElementChild as HTMLElement).offsetWidth) + 1) % BANNERS.length;
      el.scrollTo({ left: next * ((el.firstElementChild as HTMLElement).offsetWidth + 10), behavior: "smooth" });
    }, 4000);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <div className="banners" ref={ref} aria-label="Novedades" onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / ((e.currentTarget.firstElementChild as HTMLElement).offsetWidth + 10)))}>
        {BANNERS.map((b) => (
          <a key={b.href} className="banner" href={b.href}>
            <span className="emoji" aria-hidden="true">{b.emoji}</span>
            <span style={{ flex: 1 }}><strong>{b.title}</strong><span className="tiny">{b.text}</span></span>
            <span className="chev plain" />
          </a>
        ))}
      </div>
      <div className="dots" aria-hidden="true">{BANNERS.map((b, k) => <span key={b.href} data-on={k === i} />)}</div>
    </>
  );
}

export default function HomeScreen() {
  const { data, error } = useDashboard();
  if (!data) return <AppShell active="/"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;

  const { snapshot: snap, eligibility: el } = data;
  // Las retiradas ya no tienen plata: se ven solo en su detalle.
  const listed = data.goals.filter((g) => g.status !== "retirada");
  const best = Math.max(0, ...listed.filter((g) => !g.lockedByCreditId).map((g) => g.streak));
  const step = !data.goals.length
    ? { title: "Crea tu primera alcancía", text: "Cada aporte que cumplas a tiempo suma a tu historial.", href: "/metas/nueva", cta: "Crear alcancía" }
    : data.credit?.status === "activa"
      ? { title: "Paga tu próxima cuota", text: data.credit.next ? `Vence el ${fmtDate(data.credit.next.dueDate)}.` : "", href: "/credito", cta: "Ver crédito" }
      : el.eligible && !data.credit
        ? { title: "Ya puedes pedir tu primer crédito", text: "Se convierte en ahorro mientras lo pagas.", href: "/credito", cta: "Ver cómo funciona" }
        : !el.eligible && !data.credit
          ? { title: `Te faltan ${el.missing} aportes a tiempo`, text: "Para habilitar tu primer crédito.", href: "/historial", cta: "Ver mi pasaporte" }
          : { title: "Comparte tu historial con un banco", text: "Un extracto verificable, firmado por belo.", href: "/compartir", cta: "Compartir" };

  return (
    <AppShell active="/" today={data.today}>
      <header className="home-head">
        <span className="avatar" aria-hidden="true">{data.user.displayName.slice(0, 1)}</span>
        <span className="belotag">{data.user.belotag.replace(/^@/, "$")}</span>
        <button className="head-btn" aria-label="Ayuda" onClick={() => soon("Ayuda")}>?</button>
        <button className="head-btn" aria-label="Transferir" onClick={() => soon("Transferir")}><Arrow d="M7 7h12l-3-3M17 17H5l3 3" /></button>
        <button className="head-btn" aria-label="Notificaciones" onClick={() => soon("Notificaciones")}><Arrow d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 21h4" /><span className="dot" /></button>
      </header>

      <main className="content">
        <section className="balance" aria-label="Saldo">
          <div className="top-part">
            <div className="row"><span className="muted">Disponible para usar</span><span className="badge neutral">COP</span></div>
            <div className="amount">{formatMoney(data.balance)}</div>
            <div className="actions">
              <button className="act" onClick={() => soon("Depositar")}><span className="circle"><Arrow d="M7 7l10 10M17 9v8H9" /></span>Depositar</button>
              <button className="act" onClick={() => soon("Cambiar")}><span className="circle"><Arrow d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5" /></span>Cambiar</button>
              <button className="act" onClick={() => soon("Transferir")}><span className="circle"><Arrow d="M7 17L17 7M9 7h8v8" /></span>Transferir</button>
            </div>
          </div>
          <a className="pot" href="/metas/nueva"><span aria-hidden="true">🐷</span><span style={{ flex: 1 }}>Crear alcancía</span><span className="badge new">Con meta</span><span className="chev plain" /></a>
        </section>

        <Banners />

        <div className="sec-head"><h2>Atajos</h2><a className="see-more chev" href="/historial">Ver más</a></div>
        <div className="tiles">
          {NEW_FEATURES.slice(0, 4).map((f) => (
            <a key={f.href} className="tile" href={f.href}>
              <span className="badge new">Nuevo</span>
              <span className="tile-icon" aria-hidden="true">{f.emoji}</span>
              {f.label}
            </a>
          ))}
        </div>

        <div className="sec-head"><h2>Tu pasaporte</h2><span className="badge new">Nuevo</span></div>
        <section className="card hero" aria-label="Tu pasaporte financiero">
          <div className="row">
            <div className="stack" style={{ gap: 6 }}>
              <div className="tiny">Pasaporte financiero</div>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{data.levelLabel}</div>
              <div className="muted">
                {snap.score >= 80 ? "Nivel máximo" : `${data.nextLevelAt - snap.score} puntos para el siguiente nivel`}
              </div>
            </div>
            <ScoreRing score={snap.score} label={data.levelLabel} onDark />
          </div>
          <div className="row" style={{ marginTop: 14, gap: 10 }}>
            <a className="btn small" href="/historial" style={{ flex: 1 }}>Ver detalle</a>
            <a className="btn small" href="/compartir" style={{ flex: 1 }}><Icon.share /> Compartir</a>
          </div>
        </section>

        <section className="card stack">
          <Journey
            steps={[
              { label: "Ahorra", done: data.goals.length > 0, href: "/metas/nueva" },
              { label: "8 aportes", done: el.onTime >= data.creditRules.minOnTimeContributions || !!data.credit, href: "/" },
              { label: "Crédito", done: data.credit?.status === "pagada", href: "/credito" },
              { label: "Comparte", done: data.attestations.length > 0, href: "/compartir" },
            ]}
          />
        </section>

        <section className="card">
          <div className="tiny">Próximo paso</div>
          <h2 style={{ marginTop: 4 }}>{step.title}</h2>
          <p className="muted" style={{ margin: "0 0 12px" }}>{step.text}</p>
          <a className="btn" href={step.href}>{step.cta}</a>
        </section>

        <section className="card">
          <div className="row">
            <h2>Mis alcancías</h2>
            <a className="btn ghost small" href="/metas/nueva">+ Nueva</a>
          </div>
          {listed.length === 0 ? (
            <p className="muted">Aún no tienes alcancías. Ahorrar para algo concreto es la forma más fácil de empezar tu historial, y tu ahorro genera rendimiento.</p>
          ) : (
            <div className="list">
              {listed.map((g) => (
                <a key={g.id} href={`/metas/${g.id}`} className="stack" style={{ gap: 8 }}>
                  <div className="row">
                    <strong>{g.name}</strong>
                    {g.status === "cumplida" ? <span className="badge good">Cumplida</span> : g.status === "pausada" ? <span className="badge neutral">Pausada</span> : g.lockedByCreditId ? <span className="badge">Crédito</span> : null}
                  </div>
                  <ProgressBar value={g.progress} label={`Progreso de ${g.name}`} />
                  <div className="row tiny">
                    <span>
                      {formatMoney(g.savings ? g.savings.value : g.saved)} de {formatMoney(g.target)}
                      {g.savings && g.savings.earned.amount > 0 && <span className="gain nowrap"> · +{formatMoney(g.savings.earned)}</span>}
                    </span>
                    {g.nextDate && <span className="nowrap">Próximo {fmtDate(g.nextDate)}</span>}
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>

        <section className="card stack" aria-label="Crecer">
          <div className="row">
            <h2 className="row" style={{ gap: 6, justifyContent: "flex-start" }}><Icon.grow /> Haz crecer tu ahorro</h2>
            {best > 0 && <span className="badge good"><Icon.flame /> Racha de {best}</span>}
          </div>
          <p className="muted" style={{ margin: 0 }}>Tasa extra por constancia, ahorro con premios y natillera con tus amigos. Tu agente busca la mejor tasa y tú decides.</p>
          <a className="btn secondary" href="/crecer">Ir a Crecer</a>
        </section>

        <section className="row" style={{ gap: 10 }} aria-label="Perfil de la demo">
          <span className="tiny">Ver la demo como</span>
          <ProfileSwitch />
        </section>

        <section className="card row">
          <div>
            <div className="tiny">Saldo disponible</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{formatMoney(data.balance)}</div>
          </div>
          <a className="btn secondary small" href="/permisos"><Icon.shield /> Mis permisos</a>
        </section>
      </main>
    </AppShell>
  );
}
