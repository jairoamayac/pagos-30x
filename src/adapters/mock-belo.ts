import type { BeloPort } from "../ports/belo";
import type { Country, Money, Transaction, User } from "../domain/types";
import { newId } from "../domain/util";

/** Generador pseudoaleatorio con semilla: la demo se ve igual cada vez. */
const prng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

export const DEMO_USERS: User[] = [
  {
    id: "user_maria",
    belotag: "@maria.lima",
    displayName: "María",
    residenceCountry: "CO",
    originCountries: ["PE"],
    homeCurrency: "COP",
  },
];

const cop = (pesos: number): Money => ({ amount: Math.round(pesos) * 100, currency: "COP" });
const usd = (dollars: number): Money => ({ amount: Math.round(dollars * 100), currency: "USD" });

/**
 * Movimientos ficticios de María desde junio de 2026 hasta junio de 2027.
 * Descripciones "sucias" a propósito, como llegan de la vida real: la IA o las reglas las clasifican.
 */
const seedMaria = (): Transaction[] => {
  const rnd = prng(42);
  const txs: Transaction[] = [];
  const push = (date: string, amount: Money, counterparty: string, description: string, country?: Country) =>
    txs.push({ id: `tx_${txs.length.toString().padStart(4, "0")}`, userId: "user_maria", date, amount, counterparty, description, counterpartyCountry: country });

  for (let m = 0; m < 13; m++) {
    const month = new Date(Date.UTC(2026, 5 + m, 1)).toISOString().slice(0, 7);
    const d = (day: number) => `${month}-${String(day).padStart(2, "0")}`;
    push(d(1), cop(-900_000), "Inmobiliaria Chapinero", "PAGO ARRIENDO APTO 302", "CO");
    push(d(2 + Math.floor(rnd() * 2)), cop(1_500_000 + rnd() * 300_000), "Estudio Gráfico Andes SAS", "TRANSF ESTUDIO GRAF ANDES - honorarios 1Q", "CO");
    push(d(16 + Math.floor(rnd() * 2)), cop(1_450_000 + rnd() * 300_000), "Estudio Gráfico Andes SAS", "TRANSF ESTUDIO GRAF ANDES - honorarios 2Q", "CO");
    if (m % 2 === 0) push(d(10), usd(180 + Math.round(rnd() * 60)), "Northwind Remote LLC", "Payout invoice #" + (310 + m));
    push(d(5), cop(-300_000), "@rosa.lima", "envio mama lima", "PE");
    push(d(8), cop(-(120_000 + rnd() * 40_000)), "Enel Codensa / Vanti", "Servicios públicos", "CO");
    for (let k = 0; k < 6; k++)
      push(d(3 + k * 4), cop(-(40_000 + rnd() * 120_000)), ["D1", "Éxito", "Rappi", "TransMilenio", "Farmatodo", "Ara"][k], "compra QR", "CO");
  }
  // Un caso para la detección de plata que da vueltas (ingreso inflado).
  push("2026-10-20", cop(800_000), "Juan Pérez", "transferencia", "CO");
  push("2026-10-22", cop(-800_000), "Juan Pérez", "devolucion", "CO");
  // Un pago de una clienta que llegó por Nequi: belo lo ve como plata propia y no cuenta como ingreso.
  // Sirve para la apelación: con la factura, el comité opina a favor y María confirma.
  push("2026-11-12", cop(650_000), "Dayana Mora", "Recarga desde Nequi", "CO");
  return txs.sort((a, b) => b.date.localeCompare(a.date));
};

export class MockBeloAdapter implements BeloPort {
  private txs = new Map<string, Transaction[]>([["user_maria", seedMaria()]]);
  private openingBalance = new Map<string, Money>([["user_maria", cop(350_000)]]);

  async getUser(userId: string) {
    const u = DEMO_USERS.find((x) => x.id === userId);
    if (!u) throw new Error("Usuario no encontrado");
    return u;
  }

  async findByBelotag(belotag: string) {
    return DEMO_USERS.find((u) => u.belotag === belotag);
  }

  async listTransactions(userId: string, asOf: string) {
    return (this.txs.get(userId) ?? []).filter((t) => t.date <= asOf);
  }

  async getBalance(userId: string, asOf: string) {
    const user = await this.getUser(userId);
    const list = await this.listTransactions(userId, asOf);
    // Saldo en la moneda local; los USD se muestran aparte en la app real. Aquí se ignoran para simplificar.
    const local = list.filter((t) => t.amount.currency === user.homeCurrency).reduce((s, t) => s + t.amount.amount, 0);
    return { amount: (this.openingBalance.get(userId)?.amount ?? 0) + local, currency: user.homeCurrency };
  }

  async moveToPocket(userId: string, pocketId: string, amount: Money, date: string) {
    const list = this.txs.get(userId) ?? [];
    const id = newId("tx");
    list.unshift({ id, userId, date, amount: { ...amount, amount: -Math.abs(amount.amount) }, counterparty: pocketId, description: "Apartado meta", category: "aporte_meta", categorySource: "regla" });
    this.txs.set(userId, list);
    return { txId: id };
  }
}

