"use client";

import { formatMoney } from "../../domain/util";
import { AppShell, ErrorBox, fmtDate, Icon, Journey, Loading, ProfileSwitch, ProgressBar, ScoreRing, useDashboard } from "../components";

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
      <header className="top">
        <div>
          <div className="sub">Hola,</div>
          <h1>{data.user.displayName}</h1>
        </div>
        <span className="badge neutral">{data.user.belotag}</span>
      </header>

      <main className="content">
        <section className="row" style={{ gap: 10 }} aria-label="Perfil de la demo">
          <span className="tiny">Ver la demo como</span>
          <ProfileSwitch />
        </section>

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
