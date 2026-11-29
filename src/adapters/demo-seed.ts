/**
 * Segundo perfil de la demo: Jairo (@jairo.bog), venezolano en Bogotá. Datos 100 % simulados.
 *
 * Ahorra en dos alcancías que ya existían antes del inicio de la demo:
 *  - "Natillera de diciembre": en pesos digitales, con su familia en Venezuela y amigos en Colombia,
 *    Argentina y Brasil (ver domain/natillera.ts). Va en el mes 11 de 12.
 *  - "Fondo en dólares": en USDT sobre Tron, la opción más común entre venezolanos, que hoy rinde poco.
 *    Aquí el agente de rendimiento tiene algo que proponer.
 *
 * El adaptador simulado usa este mismo plan para generar los movimientos de "Apartado meta",
 * así el saldo de Jairo y sus alcancías cuadran.
 */
import type { Contribution, Goal } from "../domain/types";
import { NATILLERA_DICIEMBRE, periodDate } from "../domain/natillera";
import { addDays } from "../domain/util";

export const JAIRO_ID = "user_jairo";
const DEMO_START = "2026-11-28";

export const JAIRO_GOAL_IDS = {
  natillera: "goal_" + "0".repeat(28) + "da01",
  dolares: "goal_" + "0".repeat(28) + "da02",
} as const;

const cop = (pesos: number) => ({ amount: pesos * 100, currency: "COP" as const });

export const jairoGoals = (): Goal[] => [
  {
    id: JAIRO_GOAL_IDS.natillera,
    userId: JAIRO_ID,
    name: NATILLERA_DICIEMBRE.name,
    target: cop(2_400_000),
    dueDate: NATILLERA_DICIEMBRE.dueDate,
    contribution: cop(200_000),
    frequency: "mensual",
    status: "activa",
    createdAt: NATILLERA_DICIEMBRE.createdAt,
    savingsAsset: "COLt",
    venueId: "belo-colt",
    groupId: NATILLERA_DICIEMBRE.id,
  },
  {
    id: JAIRO_GOAL_IDS.dolares,
    userId: JAIRO_ID,
    name: "Fondo en dólares",
    target: cop(8_000_000),
    dueDate: "2027-06-30",
    contribution: cop(150_000),
    frequency: "semanal",
    status: "activa",
    createdAt: "2026-04-24",
    savingsAsset: "USDT",
    venueId: "tron-justlend-usdt",
  },
];

/** Aportes hechos antes del inicio de la demo. Un aporte tarde en cada alcancía, para que las rachas sean reales. */
export const jairoContributions = (): Contribution[] => {
  const out: Contribution[] = [];
  // Natillera: 11 de 12 meses; llegó tarde en el mes 4.
  for (let m = 0; m < 11; m++) {
    const expected = periodDate(NATILLERA_DICIEMBRE, m);
    out.push({ id: `ctb_${"0".repeat(28)}a1${m.toString(16).padStart(2, "0")}`, goalId: JAIRO_GOAL_IDS.natillera, expectedDate: expected, paidDate: m === 3 ? addDays(expected, 3) : expected, amount: cop(200_000) });
  }
  // Fondo en dólares: semanal desde mayo; el último aporte tarde fue hace 5 semanas (racha de 4).
  const dates: string[] = [];
  for (let d = addDays("2026-04-24", 7); d <= DEMO_START; d = addDays(d, 7)) dates.push(d);
  dates.forEach((expected, i) => {
    const late = i === dates.length - 5 || i === 9;
    out.push({ id: `ctb_${"0".repeat(28)}b${i.toString(16).padStart(3, "0")}`, goalId: JAIRO_GOAL_IDS.dolares, expectedDate: expected, paidDate: late ? addDays(expected, 2) : expected, amount: cop(150_000) });
  });
  return out;
};

/** Jairo aceptó participar en el sorteo antes del inicio de la demo. */
export const JAIRO_PRIZE_CONSENT = "2026-10-01";
