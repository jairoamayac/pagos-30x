import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify, type KeyObject } from "node:crypto";
import { canonicalize } from "./canonical";
import type { Statement } from "./statement";

/** Lo que viaja: el extracto + la sal + la firma. El banco recibe esto por el enlace o el QR. */
export interface SignedStatement {
  statement: Statement;
  salt: string; // hex, 16 bytes
  digest: string; // hex, SHA-256
  signature: string; // base64url, Ed25519 sobre el digest
  keyId: string;
}

export interface IssuerKey {
  keyId: string;
  privateKey: KeyObject;
  publicKeyPem: string;
}

/**
 * Llave de firma de Belo. En producción viviría en un HSM/KMS.
 * Aquí: variable de entorno BELO_SIGNING_KEY_PEM, o una llave de desarrollo generada al arrancar.
 */
export const loadIssuerKey = (pem = process.env.BELO_SIGNING_KEY_PEM, keyId = process.env.BELO_SIGNING_KEY_ID ?? "dev-1"): IssuerKey => {
  const privateKey = pem ? createPrivateKey(pem.replace(/\\n/g, "\n")) : generateKeyPairSync("ed25519").privateKey;
  if (privateKey.asymmetricKeyType !== "ed25519") throw new Error("La llave de firma debe ser Ed25519");
  const publicKeyPem = createPublicKey(privateKey).export({ type: "spki", format: "pem" }).toString();
  return { keyId, privateKey, publicKeyPem };
};

export const digestOf = (statement: Statement, salt: string): string =>
  createHash("sha256").update(canonicalize({ salt, statement })).digest("hex");

export const signStatement = (statement: Statement, key: IssuerKey): SignedStatement => {
  const salt = randomBytes(16).toString("hex");
  const digest = digestOf(statement, salt);
  const signature = sign(null, Buffer.from(digest, "hex"), key.privateKey).toString("base64url");
  return { statement, salt, digest, signature, keyId: key.keyId };
};

/** Comprueba firma e integridad. No consulta el anclaje (eso va aparte). */
export const checkSignature = (doc: SignedStatement, publicKeyPem: string): { intact: boolean; signatureValid: boolean } => {
  const recomputed = digestOf(doc.statement, doc.salt);
  const intact = recomputed === doc.digest;
  let signatureValid = false;
  try {
    signatureValid = verify(null, Buffer.from(recomputed, "hex"), createPublicKey(publicKeyPem), Buffer.from(doc.signature, "base64url"));
  } catch {
    signatureValid = false;
  }
  return { intact, signatureValid };
};
