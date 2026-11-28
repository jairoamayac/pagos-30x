import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contribution, Goal } from "../src/domain/types";
import { growthFactor, savingsValue, YIELD_RULES } from "../src/domain/yield";

const goal = (savingsAsset?: Goal["savingsAsset"]): Goal => ({
  id: "goal_1",
  userId: "u",
  name: "Portátil",
  target: { amount: 200_000_000, currency: "COP" },
  dueDate: "2027-12-31",
  contribution: { amount: 8_000_000, currency: "COP" },
  frequency: "semanal",
  status: "activa",
  createdAt: "2026-11-28",
  savingsAsset,
});
const paid = (date: string, amount = 8_000_000): Contribution => ({
  id: "c_" + date, goalId: "goal_1", expectedDate: date, paidDate: date, amount: { amount, currency: "COP" },
});

test("rendimiento: sin aportes no hay rendimiento", () => {
  const v = savingsValue(goal("COLt"), [], "2027-01-01")!;
  assert.equal(v.principal.amount, 0);
  assert.equal(v.earned.amount, 0);
});

test("rendimiento: COLt crece a la tasa anual en un año", () => {
  const v = savingsValue(goal("COLt"), [paid("2026-12-01")], "2027-12-01")!;
  const expected = Math.round(8_000_000 * (1 + YIELD_RULES.assets.COLt.apy));
  assert.ok(Math.abs(v.value.amount - expected) <= 1, `${v.value.amount} ≈ ${expected}`);
  assert.equal(v.earned.amount, v.value.amount - v.principal.amount);
  assert.equal(v.valueInAsset.currency, "COP");
});

test("rendimiento: USDC se guarda en dólares y crece a su tasa", () => {
  const v = savingsValue(goal("USDC"), [paid("2026-12-01")], "2027-12-01")!;
  assert.equal(v.valueInAsset.currency, "USD");
  const ratio = v.value.amount / v.principal.amount;
  assert.ok(Math.abs(ratio - (1 + YIELD_RULES.assets.USDC.apy)) < 0.001, `ratio ${ratio}`);
});

test("rendimiento: más tiempo da más rendimiento, nunca negativo, y es reproducible", () => {
  const cs = [paid("2026-12-05"), paid("2026-12-12"), paid("2026-12-19")];
  const a = savingsValue(goal("COLt"), cs, "2027-01-01")!;
  const b = savingsValue(goal("COLt"), cs, "2027-03-01")!;
  assert.ok(b.earned.amount > a.earned.amount);
  assert.ok(a.earned.amount >= 0);
  assert.deepEqual(savingsValue(goal("COLt"), cs, "2027-03-01"), b);
  assert.equal(growthFactor(0.1, 0), 1);
});

test("rendimiento: la alcancía de un crédito constructor no genera rendimiento", () => {
  assert.equal(savingsValue(goal(undefined), [paid("2026-12-01")], "2027-12-01"), undefined);
});

test("rendimiento: un aporte no pagado no cuenta", () => {
  const unpaid: Contribution = { ...paid("2026-12-01"), paidDate: undefined };
  assert.equal(savingsValue(goal("COLt"), [unpaid], "2027-12-01")!.principal.amount, 0);
});
