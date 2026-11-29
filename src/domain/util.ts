import type { Currency, Money } from "./types";

const DAY_MS = 86_400_000;

/** Fecha ISO corta (YYYY-MM-DD) en UTC. */
export const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

export const addDays = (iso: string, days: number): string =>
  isoDay(new Date(Date.parse(iso.slice(0, 10)) + days * DAY_MS));

export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / DAY_MS);

export const monthKey = (iso: string): string => iso.slice(0, 7);

/** Fecha corta para textos: "12 dic". */
export const fmtShortDate = (iso: string): string =>
  new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso.slice(0, 10) + "T12:00:00Z")).replace(".", "");

/** Tasas de demostración (unidades de moneda por 1 USD). No son tasas reales. */
export const DEMO_FX_PER_USD: Record<Currency, number> = {
  USD: 1,
  COP: 4000,
  PEN: 3.7,
  ARS: 1000,
  BRL: 5.5,
  BOB: 6.9,
  CLP: 950,
};

/** Convierte entre monedas con tasas de demostración. Resultado en entero. */
export const convert = (m: Money, to: Currency): Money => {
  if (m.currency === to) return m;
  const usd = m.amount / DEMO_FX_PER_USD[m.currency];
  return { amount: Math.round(usd * DEMO_FX_PER_USD[to]), currency: to };
};

export const money = (amount: number, currency: Currency): Money => {
  if (!Number.isInteger(amount)) throw new Error("El monto debe ser entero (unidad mínima)");
  return { amount, currency };
};

const DECIMALS: Record<Currency, number> = { USD: 2, COP: 2, PEN: 2, ARS: 2, BRL: 2, BOB: 2, CLP: 0 };

/** Formatea para mostrar: COP sin decimales, el resto con 2. */
export const formatMoney = (m: Money, locale = "es-CO"): string => {
  const major = m.amount / 10 ** DECIMALS[m.currency];
  const digits = m.currency === "COP" || m.currency === "CLP" ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: m.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(major);
};

/** Convierte un monto mayor (ej. 2.000.000 pesos) a unidad mínima. */
export const fromMajor = (major: number, currency: Currency): Money =>
  money(Math.round(major * 10 ** DECIMALS[currency]), currency);

export const toMajor = (m: Money): number => m.amount / 10 ** DECIMALS[m.currency];

/** Ids aleatorios no adivinables (128 bits) con prefijo legible. */
export const newId = (prefix: string): string => {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};
