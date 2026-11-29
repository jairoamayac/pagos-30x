/**
 * Natillera digital: ahorro en grupo entre países. Núcleo puro y determinístico.
 *
 * Cada integrante ahorra en su propia alcancía y en su moneda (no hay bolsa común: nadie custodia
 * la plata de otro). El grupo gana un bono de +1 punto de tasa por cada mes en que TODOS aportaron
 * a tiempo; lo paga el pozo de constancia en la fecha de la natillera.
 *
 * Teoría de juegos: es un juego de aseguramiento (bien público con umbral). Si una persona falla,
 * todo el grupo pierde el bono de ese mes, así que el coach actúa como mecanismo de coordinación:
 * avisa quién falta, sin exponer montos de nadie.
 *
 * Los integrantes distintos de la persona son simulados.
 */
import type { Contribution, Country, Money, SavingsAsset } from "./types";
import { GRACE_DAYS, isOnTime } from "./goals";
import { addDays, convert } from "./util";

export interface NatilleraMember {
  id: string;
  name: string;
  relation: string;
  city: string;
  country: Country;
  asset: SavingsAsset;
  monthly: Money;
  /** Probabilidad simulada de aportar a tiempo cada mes. */
  reliability: number;
  /** Cuántos días antes de la fecha suele aportar. */
  leadDays: number;
  isUser?: boolean;
}

export interface Natillera {
  id: string;
  name: string;
  createdAt: string;
  months: number;
  periodDays: number;
  dueDate: string;
  groupBonusApy: number;
  members: NatilleraMember[];
}

export const NATILLERA_DICIEMBRE: Natillera = {
  id: "nat_diciembre",
  name: "Natillera de diciembre",
  createdAt: "2025-12-17",
  months: 12,
  periodDays: 30,
  dueDate: "2026-12-15",
  groupBonusApy: 0.01,
  members: [
    { id: "user_jairo", name: "Jairo", relation: "Tú", city: "Bogotá", country: "CO", asset: "COLt", monthly: { amount: 20_000_000, currency: "COP" }, reliability: 1, leadDays: 0, isUser: true },
    { id: "m_emanuel", name: "Emanuel", relation: "Amigo", city: "Bogotá", country: "CO", asset: "COLt", monthly: { amount: 15_000_000, currency: "COP" }, reliability: 0.95, leadDays: 15 },
    { id: "m_carmen", name: "Carmen", relation: "Mamá", city: "Caracas", country: "VE", asset: "USDT", monthly: { amount: 4_000, currency: "USD" }, reliability: 0.92, leadDays: 14 },
    { id: "m_luis", name: "Luis", relation: "Hermano", city: "Valencia", country: "VE", asset: "USDC", monthly: { amount: 3_000, currency: "USD" }, reliability: 0.8, leadDays: 0 },
    { id: "m_sofia", name: "Sofía", relation: "Amiga", city: "Buenos Aires", country: "AR", asset: "ARGt", monthly: { amount: 6_000_000, currency: "ARS" }, reliability: 0.92, leadDays: 16 },
    { id: "m_thiago", name: "Thiago", relation: "Amigo", city: "São Paulo", country: "BR", asset: "BRAt", monthly: { amount: 25_000, currency: "BRL" }, reliability: 0.92, leadDays: 20 },
  ],
};

export const NATILLERAS: Natillera[] = [NATILLERA_DICIEMBRE];
export const natilleraById = (id: string) => NATILLERAS.find((n) => n.id === id);

export type MemberMonthStatus = "a_tiempo" | "tarde" | "pendiente" | "atrasado" | "futuro";

/** Número determinístico en [0, 1) a partir de un texto (FNV-1a de 32 bits). */
const unit = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Mezcla final (murmur3) para que cambios pequeños del texto cambien todo el número.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 2 ** 32;
};

export const periodDate = (nat: Natillera, m: number) => addDays(nat.createdAt, nat.periodDays * (m + 1));

/** Sin aporte todavía: atrasado si pasó la gracia, futuro si falta más de un período, pendiente si es el mes en curso. */
const statusBeforePaid = (nat: Natillera, due: string, today: string): MemberMonthStatus =>
  today > addDays(due, GRACE_DAYS) ? "atrasado" : addDays(due, -nat.periodDays) > today ? "futuro" : "pendiente";

export const memberMonth = (nat: Natillera, member: NatilleraMember, m: number, today: string, userContribs: Contribution[]): MemberMonthStatus => {
  const due = periodDate(nat, m);
  if (member.isUser) {
    const c = [...userContribs].sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))[m];
    if (c) return isOnTime(c.expectedDate, c.paidDate) ? "a_tiempo" : "tarde";
    return statusBeforePaid(nat, due, today);
  }
  // En diciembre todos cumplen: es el mes que más importa a la natillera.
  const onTime = m === nat.months - 1 || unit(`${member.id}:${m}`) < member.reliability;
  const paid = onTime ? addDays(due, -member.leadDays) : addDays(due, 4);
  if (paid <= today) return onTime ? "a_tiempo" : "tarde";
  return statusBeforePaid(nat, due, today);
};

export interface NatilleraMonth {
  m: number;
  due: string;
  statuses: { memberId: string; status: MemberMonthStatus }[];
  closed: boolean;
  complete: boolean;
}

export interface NatilleraView {
  id: string;
  name: string;
  dueDate: string;
  groupBonusApy: number;
  members: (Omit<NatilleraMember, "reliability" | "leadDays"> & { savedCop: Money })[];
  months: NatilleraMonth[];
  current?: NatilleraMonth;
  /** OTROS integrantes que aún no aportan este mes (la persona va aparte en `userPending`). */
  pending: string[];
  userPending: boolean;
  completeMonths: number;
  closedMonths: number;
  /** Bono de la persona (en su moneda) por los meses completos. */
  userBonus: Money;
  /** Bono de todo el grupo por los meses completos, en pesos. */
  groupBonusCop: Money;
  /** Bono del grupo que se gana si todos cumplen el mes en curso, en pesos. */
  atRiskCop: Money;
  totalSavedCop: Money;
}

const monthBonus = (principal: number, apy: number, days: number) => principal * apy * (days / 365);

/** Estado de la natillera a una fecha. `userContribs` son los aportes reales de la persona en su alcancía. */
export const natilleraView = (nat: Natillera, today: string, userContribs: Contribution[], userCurrency: Money["currency"] = "COP"): NatilleraView => {
  const sortedUser = [...userContribs].sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));
  const userPrincipalAfter = (m: number) => sortedUser.slice(0, m + 1).reduce((s, c) => s + c.amount.amount, 0);
  const memberPrincipalCop = (mem: NatilleraMember, m: number) =>
    mem.isUser ? convert({ amount: userPrincipalAfter(m), currency: userCurrency }, "COP").amount : convert(mem.monthly, "COP").amount * (m + 1);

  const months: NatilleraMonth[] = Array.from({ length: nat.months }, (_, m) => {
    const due = periodDate(nat, m);
    const statuses = nat.members.map((mem) => ({ memberId: mem.id, status: memberMonth(nat, mem, m, today, userContribs) }));
    const closed = statuses.every((s) => s.status === "a_tiempo" || s.status === "tarde" || s.status === "atrasado");
    return { m, due, statuses, closed, complete: closed && statuses.every((s) => s.status === "a_tiempo") };
  });
  const current = months.find((x) => !x.closed && x.statuses.some((s) => s.status === "pendiente" || s.status === "atrasado"));
  const pendingIds = current ? current.statuses.filter((s) => s.status === "pendiente" || s.status === "atrasado").map((s) => s.memberId) : [];
  const nameOf = (id: string) => nat.members.find((x) => x.id === id)!;
  const complete = months.filter((x) => x.complete);
  const user = nat.members.find((x) => x.isUser)!;

  const userBonus = Math.floor(complete.reduce((s, x) => s + monthBonus(userPrincipalAfter(x.m), nat.groupBonusApy, nat.periodDays), 0));
  const groupBonus = complete.reduce((s, x) => s + nat.members.reduce((t, mem) => t + monthBonus(memberPrincipalCop(mem, x.m), nat.groupBonusApy, nat.periodDays), 0), 0);
  const atRisk = current ? nat.members.reduce((t, mem) => t + monthBonus(memberPrincipalCop(mem, current.m), nat.groupBonusApy, nat.periodDays), 0) : 0;
  const savedCopOf = (mem: NatilleraMember) => {
    if (mem.isUser) return convert({ amount: userPrincipalAfter(sortedUser.length - 1), currency: userCurrency }, "COP").amount;
    const paidMonths = months.filter((x) => {
      const st = x.statuses.find((s) => s.memberId === mem.id)!.status;
      return st === "a_tiempo" || st === "tarde";
    }).length;
    return convert(mem.monthly, "COP").amount * paidMonths;
  };
  const members = nat.members.map(({ reliability: _r, leadDays: _l, ...mem }) => ({ ...mem, savedCop: { amount: savedCopOf(nat.members.find((x) => x.id === mem.id)!), currency: "COP" as const } }));

  return {
    id: nat.id,
    name: nat.name,
    dueDate: nat.dueDate,
    groupBonusApy: nat.groupBonusApy,
    members,
    months,
    current,
    pending: pendingIds.filter((id) => id !== user.id).map((id) => nameOf(id).name),
    userPending: pendingIds.includes(user.id),
    completeMonths: complete.length,
    closedMonths: months.filter((x) => x.closed).length,
    userBonus: { amount: userBonus, currency: userCurrency },
    groupBonusCop: { amount: Math.round(groupBonus), currency: "COP" },
    atRiskCop: { amount: Math.round(atRisk), currency: "COP" },
    totalSavedCop: { amount: members.reduce((s, m) => s + m.savedCop.amount, 0), currency: "COP" },
  };
};
