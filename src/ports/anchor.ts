/**
 * Puerto hacia el registro público de huellas (hashes).
 * Implementaciones: MemoryAnchor (demo sin red) y EvmAnchor (contrato en una testnet).
 * Nunca se envían datos personales: solo el digest y las fechas.
 */
export interface AnchorRecord {
  digest: string;
  issuedAt: number; // segundos unix
  expiresAt: number;
  revoked: boolean;
  ref: string; // id de transacción o referencia
}

export interface AnchorPort {
  readonly network: string;
  anchor(digest: string, issuedAt: number, expiresAt: number): Promise<AnchorRecord>;
  lookup(digest: string): Promise<AnchorRecord | undefined>;
  revoke(digest: string): Promise<void>;
  /** Enlace público para comprobar la referencia (opcional: la red simulada no tiene). */
  explorerUrl?(ref: string): string | undefined;
}
