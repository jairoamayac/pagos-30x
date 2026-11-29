/**
 * Rendimiento de las alcancías. Núcleo puro y determinístico (sin I/O).
 *
 * La persona elige dónde se guarda su ahorro:
 *  - COLt: pesos digitales. Sin riesgo de tipo de cambio frente a una alcancía en pesos.
 *  - USDC o USDT: dólares digitales. Protegen de la devaluación, pero su valor en pesos sube y baja con el dólar.
 * Cada activo vive en una opción concreta (venues.ts) y el agente puede proponer moverlo a otra
 * de la misma moneda, en otra red, si la ganancia neta lo justifica y la persona lo confirma.
 *
 * Todo es SIMULADO: no hay DeFi ni integración real (fuera de alcance). Las tasas son reales y
 * públicas (con fuente y fecha) o supuestos marcados; son variables y no están garantizadas.
 * La plata bloqueada de un crédito constructor NO genera rendimiento: así sigue siendo
 * cierto que belo no arriesga plata (ver credit.ts).
 *
 * El rendimiento NO entra al puntaje: no es un comportamiento de pago.
 */
import type { Bonus, Contribution, Currency, Goal, Money, SavingsAsset, VenueSwitch } from "./types";
import { convert, daysBetween } from "./util";
import { DEFAULT_VENUE, goalVenue, venueById } from "./venues";

const ASSET_LABEL: Record<SavingsAsset, string> = {
  COLt: "Pesos digitales",
  USDC: "Dólares digitales",
  USDT: "Dólares digitales",
  ARGt: "Pesos argentinos digitales",
  BRAt: "Reales digitales",
  CHLt: "Pesos chilenos digitales",
  PERt: "Soles digitales",
};

const assetRule = (asset: SavingsAsset) => {
  const v = venueById(DEFAULT_VENUE[asset]);
  return { label: ASSET_LABEL[asset], ticker: asset, currency: v.currency as Currency, apy: v.apy, source: v.source, venueId: v.id };
};

export const YIELD_RULES = {
  version: "2026.11.29-demo",
  assets: {
    COLt: assetRule("COLt"),
    USDC: assetRule("USDC"),
    USDT: assetRule("USDT"),
    ARGt: assetRule("ARGt"),
    BRAt: assetRule("BRAt"),
    CHLt: assetRule("CHLt"),
    PERt: assetRule("PERt"),
  } satisfies Record<SavingsAsset, { label: string; ticker: string; currency: Currency; apy: number; source: string; venueId: string }>,
} as const;

export const SAVINGS_ASSETS = Object.keys(YIELD_RULES.assets) as SavingsAsset[];
/** Activos que se ofrecen al crear una alcancía en pesos. */
export const GOAL_ASSETS: SavingsAsset[] = ["COLt", "USDC"];

export interface SavingsValue {
  asset: SavingsAsset;
  venueId: string;
  apy: number;
  /** Lo que la persona aportó, en la moneda de la alcancía. */
  principal: Money;
  /** Valor de hoy en la moneda de la alcancía (aportes + rendimiento + bonos − costos de mover). */
  value: Money;
  /** Rendimiento: value − principal − bonuses. */
  earned: Money;
  /** Bonos del pozo de constancia (racha, premio, grupo), en su valor nominal. */
  bonuses: Money;
  /** Costos de mover el ahorro entre opciones, en la moneda de la alcancía. */
  costs: Money;
  /** Valor de hoy en la moneda del activo (COP para COLt, USD para USDC o USDT). */
  valueInAsset: Money;
}

/** Interés compuesto diario sobre la tasa anual efectiva. */
export const growthFactor = (apy: number, days: number): number =>
  days <= 0 ? 1 : Math.pow(1 + apy, days / 365);

export interface SavingsExtras {
  switches?: VenueSwitch[];
  bonuses?: Bonus[];
}

/**
 * Valor de una alcancía hoy. Reproduce su historia en orden: cada aporte o bono se convierte al activo
 * el día que entró (tasas de cambio de demostración), crece a la tasa de la opción donde estaba y,
 * en cada movimiento aprobado, se descuenta el costo y sigue creciendo a la tasa de la nueva opción.
 * Si la alcancía se retiró, el cálculo se detiene en la fecha del retiro.
 */
export const savingsValue = (goal: Goal, contributions: Contribution[], today: string, extras: SavingsExtras = {}): SavingsValue | undefined => {
  const current = goalVenue(goal);
  if (!current) return undefined; // p. ej., la alcancía bloqueada de un crédito constructor
  const end = goal.withdrawn && goal.withdrawn.date < today ? goal.withdrawn.date : today;
  const switches = (extras.switches ?? []).filter((s) => s.goalId === goal.id && s.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  const bonuses = (extras.bonuses ?? []).filter((b) => b.goalId === goal.id && b.date <= end);
  const paid = contributions.filter((c) => c.goalId === goal.id && c.paidDate && c.paidDate <= end);

  type Ev = { date: string; order: number; units?: Money; sw?: VenueSwitch };
  const events: Ev[] = [
    ...paid.map((c) => ({ date: c.paidDate!, order: 0, units: c.amount })),
    ...bonuses.map((b) => ({ date: b.date, order: 1, units: b.amount })),
    ...switches.map((s) => ({ date: s.date, order: 2, sw: s })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

  let venue = switches.length ? venueById(switches[0].fromVenueId) : current;
  let balance = 0; // en la moneda del activo, con decimales
  let at = events[0]?.date ?? end;
  let costs = 0;
  for (const e of events) {
    balance *= growthFactor(venue.apy, daysBetween(at, e.date));
    at = e.date;
    if (e.units) balance += convert(e.units, venue.currency).amount;
    if (e.sw) {
      balance -= e.sw.cost.amount;
      costs += convert(e.sw.cost, goal.target.currency).amount;
      venue = venueById(e.sw.toVenueId);
    }
  }
  balance *= growthFactor(venue.apy, daysBetween(at, end));

  const principal = paid.reduce((s, c) => s + c.amount.amount, 0);
  const bonusTotal = bonuses.reduce((s, b) => s + b.amount.amount, 0);
  const valueInAsset: Money = { amount: Math.round(balance), currency: venue.currency };
  const raw = convert(valueInAsset, goal.target.currency).amount;
  // Redondeos de conversión nunca deben mostrar un rendimiento negativo.
  const valueAmount = Math.max(principal + bonusTotal - costs, raw);
  const ccy = goal.target.currency;
  return {
    asset: venue.asset,
    venueId: venue.id,
    apy: venue.apy,
    principal: { amount: principal, currency: ccy },
    value: { amount: valueAmount, currency: ccy },
    earned: { amount: valueAmount - principal - bonusTotal, currency: ccy },
    bonuses: { amount: bonusTotal, currency: ccy },
    costs: { amount: costs, currency: ccy },
    valueInAsset,
  };
};
