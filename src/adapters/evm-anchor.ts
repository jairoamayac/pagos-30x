/**
 * Anclaje real en una testnet EVM usando viem.
 * Se activa con ANCHOR_MODE=evm y las variables RPC_URL, ANCHOR_CONTRACT, ANCHOR_PRIVATE_KEY y ANCHOR_CHAIN_ID.
 *
 * Seguridad: solo firma en redes de prueba (TEST_CHAINS). Antes de la primera escritura comprueba que el
 * RPC responde con el chainId esperado, así un RPC de producción puesto por error nunca recibe una firma.
 * A la red solo van el digest (SHA-256 con sal) y las fechas.
 */
import { createPublicClient, createWalletClient, http, parseAbi, type Chain, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, foundry, sepolia } from "viem/chains";
import type { AnchorPort, AnchorRecord } from "../ports/anchor";

export const ANCHOR_ABI = parseAbi([
  "function anchor(bytes32 digest, uint64 issuedAt, uint64 expiresAt)",
  "function revoke(bytes32 digest)",
  "function lookup(bytes32 digest) view returns (bool exists, uint64 issuedAt, uint64 expiresAt, bool revoked)",
  "function issuer() view returns (address)",
  "error NotIssuer()",
  "error AlreadyAnchored()",
  "error NotFound()",
  "error InvalidDates()",
]);

/** Únicas redes donde se permite firmar. Ninguna mueve plata real. */
export const TEST_CHAINS: Record<number, Chain> = {
  [baseSepolia.id]: baseSepolia, // 84532
  [sepolia.id]: sepolia, // 11155111
  [foundry.id]: foundry, // 31337 (anvil local)
};

export const testChain = (chainId: number): Chain => {
  const chain = TEST_CHAINS[chainId];
  if (!chain) throw new Error(`ANCHOR_CHAIN_ID=${chainId} no es una red de prueba permitida (${Object.keys(TEST_CHAINS).join(", ")})`);
  return chain;
};

export class EvmAnchor implements AnchorPort {
  readonly network: string;
  private readonly chain: Chain;
  private readonly address: Hex;
  private publicClient;
  private walletClient;
  private chainChecked?: Promise<void>;
  /** digest → id de la transacción que lo ancló (para mostrar la prueba en el portal del banco). */
  private txByDigest = new Map<string, Hex>();

  constructor(rpcUrl: string, contract: string, privateKey: string, chainId: number, networkName?: string) {
    this.chain = testChain(chainId);
    this.network = networkName ?? this.chain.name;
    this.address = contract as Hex;
    const account = privateKeyToAccount(privateKey as Hex);
    this.publicClient = createPublicClient({ chain: this.chain, transport: http(rpcUrl) });
    this.walletClient = createWalletClient({ account, chain: this.chain, transport: http(rpcUrl) });
  }

  /** El RPC debe ser de la red esperada. Se comprueba una vez, antes de firmar. */
  private ensureChain() {
    this.chainChecked ??= this.publicClient.getChainId().then((id) => {
      if (id !== this.chain.id) {
        this.chainChecked = undefined;
        throw new Error(`El RPC es de la red ${id}, pero se esperaba ${this.chain.id} (${this.chain.name})`);
      }
    });
    return this.chainChecked;
  }

  private async send(functionName: "anchor" | "revoke", args: readonly unknown[]): Promise<Hex> {
    await this.ensureChain();
    // simulateContract revierte aquí, con el error del contrato, antes de gastar gas.
    const { request } = await this.publicClient.simulateContract({
      account: this.walletClient.account,
      address: this.address,
      abi: ANCHOR_ABI,
      functionName,
      args: args as never,
    });
    const hash = await this.walletClient.writeContract(request);
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`La transacción ${hash} falló en la red`);
    return hash;
  }

  async anchor(digest: string, issuedAt: number, expiresAt: number): Promise<AnchorRecord> {
    const hash = await this.send("anchor", [`0x${digest}`, BigInt(issuedAt), BigInt(expiresAt)]);
    this.txByDigest.set(digest, hash);
    return { digest, issuedAt, expiresAt, revoked: false, ref: hash };
  }

  async lookup(digest: string): Promise<AnchorRecord | undefined> {
    const [exists, issuedAt, expiresAt, revoked] = await this.publicClient.readContract({
      address: this.address,
      abi: ANCHOR_ABI,
      functionName: "lookup",
      args: [`0x${digest}`],
    });
    if (!exists) return undefined;
    // Si este proceso no lo ancló (p. ej. tras reiniciar), la referencia es el contrato.
    const ref = this.txByDigest.get(digest) ?? this.address;
    return { digest, issuedAt: Number(issuedAt), expiresAt: Number(expiresAt), revoked, ref };
  }

  async revoke(digest: string): Promise<void> {
    await this.send("revoke", [`0x${digest}`]);
  }

  explorerUrl(ref: string): string | undefined {
    const base = this.chain.blockExplorers?.default.url;
    if (!base) return undefined;
    return ref.length === 66 ? `${base}/tx/${ref}` : `${base}/address/${ref}`;
  }
}
