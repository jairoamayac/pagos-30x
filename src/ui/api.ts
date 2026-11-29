"use client";

/** Cliente de la API interna. Las pantallas no llaman a fetch directamente. */
export class ApiError extends Error {}

const call = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers }, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Algo salió mal");
  return data as T;
};
const post = <T,>(path: string, body: unknown = {}) => call<T>(path, { method: "POST", body: JSON.stringify(body) });

// Tipos de respuesta inferidos del servidor (solo tipos: no se empaqueta código del servidor).
import type { PassportApp } from "../server/app";
export type Dashboard = Awaited<ReturnType<PassportApp["dashboard"]>>;
export type Suggestion = Awaited<ReturnType<PassportApp["suggestGoal"]>>;
export type Verification = Awaited<ReturnType<PassportApp["verify"]>>;
export type Committee = Awaited<ReturnType<PassportApp["reviewCredit"]>>;
export type AppealResult = Awaited<ReturnType<PassportApp["appeal"]>>;
export type IssuedStatement = Awaited<ReturnType<PassportApp["issue"]>>;
export type Grow = Awaited<ReturnType<PassportApp["grow"]>>;
export type Agent = ReturnType<PassportApp["agentFor"]>;
export type Withdrawal = Awaited<ReturnType<PassportApp["withdrawGoal"]>>;
export type DemoProfile = "maria" | "jairo";
import type { SignedStatement } from "../attestation/signing";
import type { Frequency, Mandate, SavingsAsset, ShareableField, TxCategory } from "../domain/types";

export const api = {
  dashboard: () => call<Dashboard>("/api/dashboard"),
  suggestGoal: (b: { name: string; targetMajor: number; dueDate: string; frequency: Frequency }) => post<Suggestion>("/api/goals/suggest", b),
  createGoal: (b: { name: string; targetMajor: number; dueDate: string; frequency: Frequency; contributionMajor: number; savingsAsset: SavingsAsset }) => post<{ id: string }>("/api/goals", b),
  goalStatus: (id: string, status: "activa" | "pausada") => post(`/api/goals/${id}/status`, { status }),
  requestCredit: (principalMajor: number, installments: number) => post("/api/credit", { principalMajor, installments, confirmed: true }),
  payInstallment: () => post("/api/credit/pay", { confirmed: true }),
  issue: (b: { fields: ShareableField[]; validDays: number; audience?: { bankCountry: string; language: string } }) =>
    post<IssuedStatement>("/api/statements", { ...b, consent: true }),
  committee: () => post<Committee>("/api/committee"),
  appeal: (b: { txId: string; proposedCategory: TxCategory; claim: string; evidence: string }) => post<AppealResult>("/api/appeals", b),
  resolveAppeal: (id: string, accept: boolean) => post<AppealResult>(`/api/appeals/${id}/resolve`, { accept, confirmed: true }),
  revoke: (id: string) => post(`/api/statements/${id}/revoke`),
  getStatement: (id: string) => call<SignedStatement>(`/api/statements/${id}`),
  verify: (doc: SignedStatement) => post<Verification>("/api/verify", doc),
  // Agente de rendimiento y mecanismos para mantener el ahorro. Todo lo que mueve plata va con confirmed: true,
  // que la pantalla solo envía desde una ConfirmSheet.
  grow: () => call<Grow>("/api/grow"),
  agent: (id: string) => call<Agent>(`/api/goals/${id}/agent`),
  mandate: (id: string, m: Omit<Mandate, "approvedAt">) => post<Mandate>(`/api/goals/${id}/mandate`, { ...m, confirmed: true }),
  switchVenue: (id: string, toVenueId: string) => post(`/api/goals/${id}/switch`, { toVenueId, confirmed: true }),
  withdraw: (id: string) => post<Withdrawal>(`/api/goals/${id}/withdraw`, { confirmed: true }),
  prizeOptIn: (optIn: boolean) => post<{ optedIn: boolean; since?: string }>("/api/grow/prize", { optIn, confirmed: true }),
  profile: () => call<{ profile: DemoProfile; userId: string }>("/api/demo/profile"),
  setProfile: (profile: DemoProfile) => post<{ profile: DemoProfile }>("/api/demo/profile", { profile }),
  advance: (days: number) => post<{ today: string }>("/api/demo/advance", { days }),
  reset: () => post("/api/demo/reset"),
};
