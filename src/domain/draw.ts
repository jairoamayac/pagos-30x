/**
 * Sorteo verificable del ahorro con premios (compromiso y revelación). SOLO SERVIDOR: usa node:crypto.
 *
 * 1. Antes del ciclo se publica el compromiso: SHA-256 de la sal.
 * 2. Al cerrar el ciclo se revela la sal. Boleto ganador = SHA-256(sal + ":" + ciclo) mod total de boletos.
 * 3. Cualquiera puede comprobar que la sal corresponde al compromiso y recalcular el boleto.
 *
 * En la demo la sal se deriva del número de ciclo para que todo sea reproducible.
 * En producción la sal es aleatoria y secreta hasta el cierre del ciclo.
 */
import { createHash } from "node:crypto";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export const DRAW_RULES = { version: "draw-v1", domain: "pasaporte-demo" } as const;

export const drawSalt = (cycle: number) => sha256(`${DRAW_RULES.domain}:${cycle}`);
export const drawCommit = (cycle: number) => sha256(drawSalt(cycle));

export const pickTicket = (salt: string, cycle: number, totalTickets: number): number =>
  Number(BigInt("0x" + sha256(`${salt}:${cycle}`)) % BigInt(totalTickets));

export interface DrawEntry {
  id: string;
  tickets: number;
}

export interface DrawResult {
  cycle: number;
  commit: string;
  salt: string;
  totalTickets: number;
  /** -1 si no hubo boletos. */
  winningTicket: number;
  winnerId?: string;
}

/** Los boletos se ordenan por id del participante y se numeran de forma consecutiva. */
export const runDraw = (cycle: number, entries: DrawEntry[]): DrawResult => {
  const salt = drawSalt(cycle);
  const commit = drawCommit(cycle);
  const sorted = entries.filter((e) => e.tickets > 0).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const total = sorted.reduce((s, e) => s + e.tickets, 0);
  if (total === 0) return { cycle, commit, salt, totalTickets: 0, winningTicket: -1 };
  const winningTicket = pickTicket(salt, cycle, total);
  let acc = 0;
  let winnerId: string | undefined;
  for (const e of sorted) {
    if (winningTicket < acc + e.tickets) {
      winnerId = e.id;
      break;
    }
    acc += e.tickets;
  }
  return { cycle, commit, salt, totalTickets: total, winningTicket, winnerId };
};

/** Comprobación pública: la sal revelada corresponde al compromiso y el boleto sale de ella. */
export const verifyDraw = (r: Pick<DrawResult, "cycle" | "commit" | "salt" | "totalTickets" | "winningTicket">): boolean =>
  r.totalTickets > 0 && sha256(r.salt) === r.commit && pickTicket(r.salt, r.cycle, r.totalTickets) === r.winningTicket;
