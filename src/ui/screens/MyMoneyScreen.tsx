"use client";

import { formatMoney } from "../../domain/util";
import { YIELD_RULES } from "../../domain/yield";
import { AppShell, ErrorBox, Loading, pct, ProgressBar, useDashboard } from "../components";

/** "Mi plata" como en belo: lo disponible arriba y lo reservado (alcancías) abajo, en listas agrupadas. */
export default function MyMoneyScreen() {
  const { data, error } = useDashboard();
  if (!data) return <AppShell active="/mi-plata"><Loading /><div className="content"><ErrorBox message={error} /></div></AppShell>;
  const goals = data.goals.filter((g) => g.status !== "retirada");
  return (
    <AppShell active="/mi-plata" today={data.today}>
      <header className="top"><h1>Mi plata</h1></header>
      <main className="content">
        <div className="section-label">Disponible</div>
        <div className="group">
          <div className="group-row">
            <span className="icon-circle" aria-hidden="true">🇨🇴</span>
            <span className="grow"><strong>Pesos digitales</strong><span className="tiny">COLt</span></span>
            <span className="rate">{pct(YIELD_RULES.assets.COLt.apy)}</span>
            <strong>{formatMoney(data.balance)}</strong>
          </div>
        </div>
        <div className="section-label">Reservado</div>
        <div className="group">
          {goals.map((g) => (
            <a key={g.id} className="group-row" href={`/metas/${g.id}`}>
              <span className="icon-circle" aria-hidden="true">🐷</span>
              <span className="grow">
                <strong>{g.name}</strong>
                <ProgressBar value={g.progress} label={`Progreso de ${g.name}`} />
                <span className="tiny">{formatMoney(g.savings ? g.savings.value : g.saved)} de {formatMoney(g.target)}</span>
              </span>
              <span className="chev plain" />
            </a>
          ))}
          <a className="group-row" href="/metas/nueva">
            <span className="grow"><strong>Alcancías</strong><span className="tiny">Ahora con meta, fecha y aporte programado</span></span>
            <span className="badge new">Nuevo</span>
            <span className="chev">Crear nueva</span>
          </a>
        </div>
      </main>
    </AppShell>
  );
}
