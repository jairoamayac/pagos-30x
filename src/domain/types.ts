// Tipos del dominio. Montos SIEMPRE en enteros de la unidad mínima (centavos).

export type Currency = "COP" | "USD" | "PEN" | "ARS" | "BRL" | "BOB" | "CLP";
export type Country = "CO" | "PE" | "AR" | "BR" | "BO" | "CL" | "VE";

export interface Money {
  amount: number; // entero, unidad mínima
  currency: Currency;
}

export interface User {
  id: string;
  belotag: string;
  displayName: string;
  residenceCountry: Country;
  originCountries: Country[];
  homeCurrency: Currency;
}

export type TxCategory =
  | "ingreso"
  | "remesa_enviada"
  | "arriendo"
  | "servicios"
  | "gasto"
  | "aporte_meta"
  | "cuota_credito"
  | "transferencia_propia"
  | "otro";

export interface Transaction {
  id: string;
  userId: string;
  date: string; // ISO
  amount: Money; // positivo = entra, negativo = sale
  counterparty: string;
  counterpartyCountry?: Country;
  description: string;
  category?: TxCategory;
  categorySource?: "regla" | "ia" | "persona";
  /** La persona apeló, el comité opinó a favor y ella confirmó: ya no se trata como plata que dio vueltas. */
  reviewedByAppeal?: boolean;
}

export type GoalStatus = "activa" | "pausada" | "cumplida" | "retirada";
/**
 * Dónde se guarda el ahorro (ver yield.ts y venues.ts). COLt es el peso digital que muestra belo;
 * ARGt, BRAt, CHLt y PERt siguen el mismo patrón y son nombres de demostración.
 */
export type SavingsAsset = "COLt" | "USDC" | "USDT" | "ARGt" | "BRAt" | "CHLt" | "PERt";
export type RiskTier = "bajo" | "medio" | "alto";
export type Frequency = "semanal" | "quincenal" | "mensual";

export interface Goal {
  id: string;
  userId: string;
  name: string;
  target: Money;
  dueDate: string;
  contribution: Money;
  frequency: Frequency;
  status: GoalStatus;
  createdAt: string;
  lockedByCreditId?: string; // alcancía creada por un crédito constructor
  savingsAsset?: SavingsAsset; // sin valor = no genera rendimiento (p. ej., la del crédito)
  venueId?: string; // opción donde está hoy el ahorro (venues.ts); sin valor = la opción por defecto del activo
  mandate?: Mandate; // límites que la persona aprobó para el agente
  withdrawn?: { date: string; returned: Money; forfeited: Money };
  groupId?: string; // natillera a la que pertenece (natillera.ts)
}

/**
 * Límites que la persona aprueba para el agente de rendimiento. Filtran QUÉ puede proponer;
 * cada movimiento igual necesita su confirmación. El agente nunca mueve plata solo.
 */
export interface Mandate {
  maxRisk: RiskTier;
  /** Diferencia mínima de tasa anual para proponer un cambio (0,005 = medio punto). */
  minApyDelta: number;
  /** Máximo de movimientos en 90 días. */
  maxSwitchesPer90d: number;
  approvedAt?: string; // sin valor = límites predeterminados
}

/** Movimiento del ahorro entre opciones, aprobado por la persona. */
export interface VenueSwitch {
  id: string;
  goalId: string;
  date: string;
  fromVenueId: string;
  toVenueId: string;
  cost: Money; // en la moneda del activo
}

/** Plata que entra a una alcancía desde el pozo de constancia. No cuenta como aporte. */
export interface Bonus {
  id: string;
  goalId: string;
  date: string;
  amount: Money; // en la moneda de la alcancía
  kind: "racha" | "premio" | "grupo";
  cycle?: number;
}

export interface Contribution {
  id: string;
  goalId: string;
  expectedDate: string;
  paidDate?: string;
  amount: Money;
}

export type CreditStatus = "activa" | "pagada" | "cancelada";

export interface CreditLine {
  id: string;
  userId: string;
  kind: "constructor" | "garantia";
  principal: Money;
  installments: number;
  status: CreditStatus;
  createdAt: string;
  goalId: string; // donde queda bloqueado el monto
}

export interface Installment {
  id: string;
  creditId: string;
  dueDate: string;
  paidDate?: string;
  amount: Money;
}

export interface PassportSignals {
  monthsOfHistory: number;
  incomeMonths: number; // meses con al menos un ingreso
  incomeRegularity: number; // 0..1
  avgMonthlyIncome: Money;
  contributionsDue: number;
  contributionsOnTime: number;
  installmentsDue: number;
  installmentsOnTime: number;
  recurringPaymentsMonths: number; // meses con remesa/arriendo pagado
  countries: Country[];
  flaggedCircularFlows: number;
  /**
   * Ingresos del período que cuentan porque la persona ganó una apelación. Los declaró ella
   * y los revisó el comité de IA, pero belo no los verificó con un tercero. No entran a la
   * fórmula: solo se informan para que el banco sepa qué parte del ingreso es declarada.
   */
  appealedIncomeCount: number;
  appealedIncomeTotal: Money;
}

export type PassportLevel = "empezando" | "constante" | "listo_credito" | "historial_solido";

export interface PassportSnapshot {
  id: string;
  userId: string;
  asOf: string;
  formulaVersion: string;
  signals: PassportSignals;
  score: number; // 0..100, fórmula transparente
  level: PassportLevel;
}

export type ShareableField =
  | "ingresos"
  | "aportes"
  | "cuotas"
  | "pagos_recurrentes"
  | "paises"
  | "comite";
