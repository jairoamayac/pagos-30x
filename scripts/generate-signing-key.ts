import { generateKeyPairSync } from "node:crypto";

// Genera una llave Ed25519 para BELO_SIGNING_KEY_PEM (una sola línea, con \n escapados).
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
console.log("BELO_SIGNING_KEY_PEM=" + JSON.stringify(pem).slice(1, -1));
console.log("\n# Llave pública (se publica en /api/issuer-keys):\n" + publicKey.export({ type: "spki", format: "pem" }));
