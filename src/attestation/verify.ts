import type { AnchorPort } from "../ports/anchor";
import { checkSignature, type SignedStatement } from "./signing";

export type VerificationStatus = "autentico" | "alterado" | "vencido" | "revocado" | "no_registrado";

export interface VerificationResult {
  status: VerificationStatus;
  checks: { label: string; ok: boolean }[];
  anchorRef?: string;
  explorerUrl?: string;
  network: string;
}

/**
 * Verifica tres cosas por separado:
 * 1) que el contenido no cambió (hash), 2) que lo firmó Belo, 3) que está anclado, vigente y no revocado.
 */
export const verifySignedStatement = async (
  doc: SignedStatement,
  issuerPublicKeys: Record<string, string>,
  anchor: AnchorPort,
  nowSec: number,
): Promise<VerificationResult> => {
  const pem = issuerPublicKeys[doc.keyId];
  const { intact, signatureValid } = pem ? checkSignature(doc, pem) : { intact: false, signatureValid: false };
  const rec = await anchor.lookup(doc.digest);
  const expired = !!rec && rec.expiresAt < nowSec;

  const checks = [
    { label: "El contenido no fue modificado", ok: intact },
    { label: "Firmado por belo", ok: signatureValid },
    { label: "Registrado en la red pública", ok: !!rec },
    { label: "Vigente", ok: !!rec && !expired },
    { label: "No revocado por la persona", ok: !!rec && !rec.revoked },
  ];

  let status: VerificationStatus;
  if (!intact || !signatureValid) status = "alterado";
  else if (!rec) status = "no_registrado";
  else if (rec.revoked) status = "revocado";
  else if (expired) status = "vencido";
  else status = "autentico";

  return { status, checks, anchorRef: rec?.ref, explorerUrl: rec ? anchor.explorerUrl?.(rec.ref) : undefined, network: anchor.network };
};
