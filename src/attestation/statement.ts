import type { Country, Money, PassportLevel, PassportSnapshot, ShareableField, User } from "../domain/types";

/** El contenido del extracto. Solo lleva los campos que la persona eligió compartir. */
export interface Statement {
  v: 1;
  type: "PasaporteFinancieroBelo";
  issuer: string;
  subject: { belotag: string; residenceCountry: Country };
  asOf: string;
  issuedAt: string;
  expiresAt: string;
  formulaVersion: string;
  score: number;
  level: PassportLevel;
  monthsOfHistory: number;
  shared: ShareableField[];
  data: {
    ingresos?: { incomeMonths: number; incomeRegularity: number; avgMonthlyIncome: Money };
    aportes?: { due: number; onTime: number };
    cuotas?: { due: number; onTime: number };
    pagos_recurrentes?: { months: number };
    paises?: { countries: Country[] };
  };
  audience?: { bankCountry: Country; language: "es" | "pt" | "en" };
}

export const ISSUER = "belo (prototipo, datos simulados)";

/** Builder: arma el extracto con divulgación selectiva. */
export const buildStatement = (
  user: User,
  snap: PassportSnapshot,
  fields: ShareableField[],
  issuedAt: string,
  expiresAt: string,
  audience?: Statement["audience"],
): Statement => {
  if (fields.length === 0) throw new Error("Elige al menos un dato para compartir");
  const s = snap.signals;
  const want = new Set(fields);
  return {
    v: 1,
    type: "PasaporteFinancieroBelo",
    issuer: ISSUER,
    subject: { belotag: user.belotag, residenceCountry: user.residenceCountry },
    asOf: snap.asOf,
    issuedAt,
    expiresAt,
    formulaVersion: snap.formulaVersion,
    score: snap.score,
    level: snap.level,
    monthsOfHistory: s.monthsOfHistory,
    shared: [...want].sort(),
    data: {
      ingresos: want.has("ingresos")
        ? { incomeMonths: s.incomeMonths, incomeRegularity: s.incomeRegularity, avgMonthlyIncome: s.avgMonthlyIncome }
        : undefined,
      aportes: want.has("aportes") ? { due: s.contributionsDue, onTime: s.contributionsOnTime } : undefined,
      cuotas: want.has("cuotas") ? { due: s.installmentsDue, onTime: s.installmentsOnTime } : undefined,
      pagos_recurrentes: want.has("pagos_recurrentes") ? { months: s.recurringPaymentsMonths } : undefined,
      paises: want.has("paises") ? { countries: s.countries } : undefined,
    },
    audience,
  };
};
