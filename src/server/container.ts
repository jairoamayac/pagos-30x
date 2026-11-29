import { MockBeloAdapter } from "../adapters/mock-belo";
import { MemoryAnchor } from "../adapters/memory-anchor";
import type { AnchorPort } from "../ports/anchor";
import { AiService } from "../ai/service";
import { llmFromEnv } from "../ai/llm";
import { PassportApp } from "./app";

/** Usuario de la demo por defecto. En producción saldría de la sesión de belo. */
export const DEMO_USER_ID = "user_maria";

/** Perfiles de la demo: María (guion principal) y Jairo (natillera y ángulo transfronterizo). */
export const DEMO_PROFILES = { maria: "user_maria", jairo: "user_jairo" } as const;
export type DemoProfile = keyof typeof DEMO_PROFILES;

const makeAnchor = async (): Promise<AnchorPort> => {
  if (process.env.ANCHOR_MODE === "evm") {
    const { EvmAnchor } = await import("../adapters/evm-anchor");
    const { RPC_URL, ANCHOR_CONTRACT, ANCHOR_PRIVATE_KEY, ANCHOR_NETWORK_NAME, ANCHOR_CHAIN_ID } = process.env;
    if (!RPC_URL || !ANCHOR_CONTRACT || !ANCHOR_PRIVATE_KEY) throw new Error("Faltan variables para ANCHOR_MODE=evm");
    return new EvmAnchor(RPC_URL, ANCHOR_CONTRACT, ANCHOR_PRIVATE_KEY, Number(ANCHOR_CHAIN_ID ?? 84532), ANCHOR_NETWORK_NAME || undefined);
  }
  return new MemoryAnchor();
};

const g = globalThis as unknown as { __passportApp?: Promise<PassportApp> };

/** Una sola instancia por proceso (sobrevive a la recarga en caliente de Next.js). */
export const getApp = (): Promise<PassportApp> =>
  (g.__passportApp ??= makeAnchor().then((anchor) => new PassportApp(new MockBeloAdapter(), anchor, new AiService(llmFromEnv()))));
