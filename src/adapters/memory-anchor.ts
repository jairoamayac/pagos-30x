import { createHash } from "node:crypto";
import type { AnchorPort, AnchorRecord } from "../ports/anchor";

/** Registro en memoria que imita al contrato. Útil sin red y en los tests. */
export class MemoryAnchor implements AnchorPort {
  readonly network = "simulada (memoria)";
  private records = new Map<string, AnchorRecord>();

  async anchor(digest: string, issuedAt: number, expiresAt: number) {
    if (this.records.has(digest)) throw new Error("Ese extracto ya está anclado");
    const ref = "0x" + createHash("sha256").update("tx:" + digest).digest("hex");
    const rec: AnchorRecord = { digest, issuedAt, expiresAt, revoked: false, ref };
    this.records.set(digest, rec);
    return rec;
  }

  async lookup(digest: string) {
    return this.records.get(digest);
  }

  async revoke(digest: string) {
    const rec = this.records.get(digest);
    if (!rec) throw new Error("Extracto no encontrado");
    rec.revoked = true;
  }
}
