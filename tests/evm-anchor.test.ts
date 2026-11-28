/**
 * Integración de EvmAnchor contra una red local (anvil, de Foundry).
 * Se salta sola si anvil o el contrato compilado (forge build) no están disponibles,
 * así `npm test` sigue en verde en cualquier máquina. Para correrla: npm run test:evm
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { Hex } from "viem";
import { EvmAnchor, testChain } from "../src/adapters/evm-anchor";
import { deployAnchor } from "../scripts/deploy-anchor";

const ANVIL = [join(homedir(), ".foundry/bin/anvil"), "anvil"].find((p) => spawnSync(p, ["--version"]).status === 0);
const ARTIFACT = new URL("../contracts/out/PassportAnchor.sol/PassportAnchor.json", import.meta.url);
const skip = !ANVIL ? "anvil no está instalado" : !existsSync(ARTIFACT) ? "falta compilar el contrato (forge build)" : false;

const PORT = 8546;
const RPC = `http://127.0.0.1:${PORT}`;
// Primera cuenta determinística de anvil: solo existe en la red local de pruebas.
const ANVIL_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");

let node: ChildProcess | undefined;
after(() => node?.kill());

const startAnvil = async () => {
  node = spawn(ANVIL!, ["--port", String(PORT), "--silent"], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) });
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("anvil no arrancó");
};

test("solo se permite firmar en redes de prueba", () => {
  assert.throws(() => testChain(1), /no es una red de prueba/); // Ethereum mainnet
  assert.throws(() => testChain(8453), /no es una red de prueba/); // Base mainnet
  assert.equal(testChain(84532).name, "Base Sepolia");
});

test("EvmAnchor: anclar, consultar y revocar contra anvil", { skip }, async () => {
  await startAnvil();
  const { address } = await deployAnchor(RPC, ANVIL_KEY, 31337);
  const anchor = new EvmAnchor(RPC, address, ANVIL_KEY, 31337);

  const d = digest("extracto-1");
  assert.equal(await anchor.lookup(d), undefined, "aún no registrado");

  const rec = await anchor.anchor(d, 1_800_000_000, 1_800_086_400);
  assert.match(rec.ref, /^0x[0-9a-f]{64}$/, "la referencia es el id de la transacción");

  const found = await anchor.lookup(d);
  assert.deepEqual(found, { digest: d, issuedAt: 1_800_000_000, expiresAt: 1_800_086_400, revoked: false, ref: rec.ref });

  await assert.rejects(anchor.anchor(d, 1_800_000_000, 1_800_086_400), /AlreadyAnchored/, "no se ancla dos veces");

  await anchor.revoke(d);
  assert.equal((await anchor.lookup(d))?.revoked, true);

  // Un RPC de otra red no recibe firmas.
  const wrong = new EvmAnchor(RPC, address, ANVIL_KEY, 84532);
  await assert.rejects(wrong.anchor(digest("extracto-2"), 1, 2), /se esperaba 84532/);
});
