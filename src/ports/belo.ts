import type { Money, Transaction, User } from "../domain/types";

/**
 * Puerto hacia Belo. El núcleo solo conoce esta interfaz.
 * Hoy: MockBeloAdapter (datos ficticios). Mañana: BeloApiAdapter (API real).
 */
export interface BeloPort {
  getUser(userId: string): Promise<User>;
  findByBelotag(belotag: string): Promise<User | undefined>;
  /** Movimientos hasta `asOf` inclusive, más recientes primero. */
  listTransactions(userId: string, asOf: string): Promise<Transaction[]>;
  getBalance(userId: string, asOf: string): Promise<Money>;
  /** Mueve plata del saldo a un "apartado" de meta dentro de Belo. */
  moveToPocket(userId: string, pocketId: string, amount: Money, date: string): Promise<{ txId: string }>;
  /** Devuelve plata de un apartado al saldo (retiro de una alcancía). */
  moveFromPocket(userId: string, pocketId: string, amount: Money, date: string): Promise<{ txId: string }>;
  /** Solo adaptadores de demostración: vuelve a los datos iniciales. */
  resetDemo?(): void;
}
