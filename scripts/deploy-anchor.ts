/**
 * Despliega contracts/PassportAnchor.sol en una red de prueba.
 * Uso: npm run anchor:deploy   (lee RPC_URL, ANCHOR_PRIVATE_KEY y ANCHOR_CHAIN_ID de .env.local)
 * El emisor (issuer) del contrato es la cuenta de ANCHOR_PRIVATE_KEY. Nunca imprime la llave.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createPublicClient, createWalletClient, formatEther, http, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { testChain } from "../src/adapters/evm-anchor";

export const loadArtifact = (): { abi: Abi; bytecode: Hex } => {
  const art = JSON.parse(readFileSync(new URL("../contracts/out/PassportAnchor.sol/PassportAnchor.json", import.meta.url), "utf8"));
  return { abi: art.abi as Abi, bytecode: art.bytecode.object as Hex };
};

export const deployAnchor = async (rpcUrl: string, privateKey: Hex, chainId: number) => {
  const chain = testChain(chainId);
  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });
  const rpcChain = await publicClient.getChainId();
  if (rpcChain !== chain.id) throw new Error(`El RPC es de la red ${rpcChain}, se esperaba ${chain.id}`);
  const { abi, bytecode } = loadArtifact();
  const hash = await walletClient.deployContract({ abi, bytecode, args: [account.address] });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`El despliegue falló: ${hash}`);
  return { address: receipt.contractAddress, hash, block: receipt.blockNumber, issuer: account.address, chain };
};

const main = async () => {
  const { RPC_URL, ANCHOR_PRIVATE_KEY, ANCHOR_CHAIN_ID } = process.env;
  if (!RPC_URL || !ANCHOR_PRIVATE_KEY) throw new Error("Faltan RPC_URL o ANCHOR_PRIVATE_KEY en .env.local");
  const chainId = Number(ANCHOR_CHAIN_ID ?? 84532);
  const chain = testChain(chainId);
  const account = privateKeyToAccount(ANCHOR_PRIVATE_KEY as Hex);
  const balance = await createPublicClient({ chain, transport: http(RPC_URL) }).getBalance({ address: account.address });
  console.log(`Red: ${chain.name} (${chainId}) · emisor: ${account.address} · saldo: ${formatEther(balance)} ETH de prueba`);
  if (balance === 0n) throw new Error("La cuenta no tiene ETH de prueba. Cárgala desde un faucet de la red.");
  const r = await deployAnchor(RPC_URL, ANCHOR_PRIVATE_KEY as Hex, chainId);
  const explorer = r.chain.blockExplorers?.default.url;
  console.log(`\nContrato desplegado en el bloque ${r.block}`);
  console.log(`ANCHOR_CONTRACT=${r.address}`);
  if (explorer) console.log(`\nTransacción: ${explorer}/tx/${r.hash}\nContrato:    ${explorer}/address/${r.address}`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
