import type { Country, Transaction, TxCategory } from "../domain/types";

export interface Classification {
  id: string;
  category: TxCategory;
  confidence: number; // 0..1
  source: "regla" | "ia";
}

/** Reglas fijas. Mandan sobre la IA: si una regla es segura, la IA no se consulta. */
export const classifyByRules = (t: Transaction, residence: Country): Classification => {
  const d = `${t.description} ${t.counterparty}`.toLowerCase();
  const inbound = t.amount.amount > 0;
  const r = (category: TxCategory, confidence: number): Classification => ({ id: t.id, category, confidence, source: "regla" });

  if (t.category) return { id: t.id, category: t.category, confidence: 1, source: "regla" };
  if (!inbound && /arriendo|alquiler|canon/.test(d)) return r("arriendo", 0.95);
  if (!inbound && /servicios|enel|codensa|vanti|epm|acueducto/.test(d)) return r("servicios", 0.9);
  if (!inbound && t.counterparty.startsWith("@") && t.counterpartyCountry && t.counterpartyCountry !== residence)
    return r("remesa_enviada", 0.9);
  if (inbound && /honorarios|payout|invoice|nomina|nómina|salario|pago servicios prof/.test(d)) return r("ingreso", 0.92);
  if (!inbound && /compra|qr|rappi|d1|éxito|exito|ara|farmatodo|transmilenio/.test(d)) return r("gasto", 0.85);
  if (inbound && /recarga desde|desde nequi|desde daviplata|entre mis cuentas/.test(d)) return r("transferencia_propia", 0.8);
  if (inbound) return r("ingreso", 0.5); // dudoso: puede ser un préstamo de un amigo
  return r("otro", 0.4);
};
