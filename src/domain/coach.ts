/**
 * Coach: agente determinístico que motiva a la persona. Núcleo puro.
 *
 * Es una máquina de reglas con prioridad fija: mismas entradas, mismos mensajes. Cada mensaje trae
 * sus cifras en `facts`; la IA solo puede reescribir el texto usando esas cifras (ver ai/service.ts).
 * El coach nunca mueve plata: sus botones llevan a una pantalla donde la persona confirma.
 */
import type { GoalStatus, Money } from "./types";
import { fmtShortDate, formatMoney } from "./util";

export type NudgeKind = "racha_en_riesgo" | "pausada" | "grupo" | "credito" | "propuesta" | "subir_nivel" | "meta_cerca" | "premio" | "celebrar";

export const COACH_RULES = {
  version: "coach-v2",
  priority: { racha_en_riesgo: 95, pausada: 90, grupo: 85, credito: 80, propuesta: 70, subir_nivel: 60, meta_cerca: 50, premio: 40, celebrar: 30 } as Record<NudgeKind, number>,
  levelUpWithin: 2,
  goalNearAt: 0.8,
} as const;

export interface Nudge {
  kind: NudgeKind;
  priority: number;
  goalId?: string;
  title: string;
  text: string;
  /** Cifras que el texto puede usar. La IA no puede escribir otras. */
  facts: Record<string, string | number>;
  cta?: { label: string; href: string };
}

export interface CoachGoalFacts {
  goalId: string;
  name: string;
  status: GoalStatus;
  streak: number;
  tierLabel: string;
  nextTier?: { label: string; missing: number; bonusApyPct: string };
  progress: number;
  nextDate?: string;
  daysToDue: number;
  proposal?: { toLabel: string; deltaApyPct: string; net: Money };
  /** `pending`: OTROS integrantes que aún no aportan este mes. */
  natillera?: { pending: string[]; userPending: boolean; atRisk: Money; completeMonths: number };
  /** Rendimiento que se pierde si retira hoy (para el mensaje de pausa). */
  earned?: Money;
}

export interface CoachInput {
  goals: CoachGoalFacts[];
  prize?: { optedIn: boolean; tickets: number; pot: Money; nextDrawDate: string };
  lastBonus?: { amount: Money; kind: "racha" | "premio" | "grupo"; goalName: string; date: string };
  /**
   * Consejo del asesor de crédito (domain/credit-advice.ts). El coach solo lo muestra:
   * el monto y las cuotas los decidió esa regla, no esta.
   */
  credit?: { state: string; title: string; text: string; facts: Record<string, string | number> };
}

const pctOf = (x: number) => Math.round(x * 100);

const join = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`);

/** Mensajes ordenados por prioridad (el primero es el que se muestra arriba). */
export const coachNudges = (input: CoachInput): Nudge[] => {
  const out: Omit<Nudge, "priority">[] = [];
  for (const g of input.goals) {
    if (g.status === "retirada") continue;
    const href = `/metas/${g.goalId}`;
    if (g.status === "pausada" && g.streak > 0) {
      out.push({
        kind: "racha_en_riesgo", goalId: g.goalId,
        title: `Tu racha de ${g.streak} está en pausa`,
        text: `"${g.name}" está pausada. Si la reanudas antes del próximo aporte conservas tu racha de ${g.streak} y tu ${g.tierLabel.toLowerCase()}.`,
        facts: { racha: g.streak },
        cta: { label: "Reanudar", href },
      });
    } else if (g.status === "pausada") {
      out.push({
        kind: "pausada", goalId: g.goalId,
        title: `"${g.name}" está en pausa`,
        text: g.earned && g.earned.amount > 0
          ? `Tu ahorro sigue rindiendo: ya ganaste ${formatMoney(g.earned)}. Reanuda los aportes para volver a sumar a tu historial.`
          : "Reanuda los aportes para volver a sumar a tu historial.",
        facts: g.earned ? { rendimiento: formatMoney(g.earned) } : {},
        cta: { label: "Ver alcancía", href },
      });
    }
    if (g.natillera && (g.natillera.pending.length > 0 || g.natillera.userPending) && g.status !== "cumplida") {
      const names = g.natillera.userPending ? [...g.natillera.pending, "tú"] : g.natillera.pending;
      const who = names.length === 1 && g.natillera.userPending ? "Solo faltas tú" : `${names.length === 1 ? "Falta" : "Faltan"} ${join(names)}`;
      out.push({
        kind: "grupo", goalId: g.goalId,
        title: `${who} para el bono del grupo`,
        text: `Si todos aportan a tiempo este mes, el grupo gana ${formatMoney(g.natillera.atRisk)} de bono. Ya van ${g.natillera.completeMonths} meses completos.`,
        facts: { bono: formatMoney(g.natillera.atRisk), meses: g.natillera.completeMonths },
        cta: { label: "Ver natillera", href: "/crecer#natillera" },
      });
    }
    if (g.proposal && g.proposal.net.amount > 0 && g.status !== "cumplida") {
      out.push({
        kind: "propuesta", goalId: g.goalId,
        title: `Puedes ganar ${g.proposal.deltaApyPct} más al año`,
        text: `En ${g.proposal.toLabel} tu ahorro de "${g.name}" rendiría ${g.proposal.deltaApyPct} más. Descontando el costo del cambio, ganarías ${formatMoney(g.proposal.net)}. Tú decides.`,
        facts: { diferencia: g.proposal.deltaApyPct, neto: formatMoney(g.proposal.net) },
        cta: { label: "Revisar propuesta", href },
      });
    }
    if (g.status === "activa" && g.nextTier && g.nextTier.missing <= COACH_RULES.levelUpWithin) {
      out.push({
        kind: "subir_nivel", goalId: g.goalId,
        title: `${g.nextTier.missing === 1 ? "Te falta 1 aporte" : `Te faltan ${g.nextTier.missing} aportes`} para ${g.nextTier.label.toLowerCase()}`,
        text: `Con ${g.nextTier.label.toLowerCase()} tu ahorro gana ${g.nextTier.bonusApyPct} extra al año, pagado por el pozo de constancia.${g.nextDate ? ` Tu próximo aporte es el ${fmtShortDate(g.nextDate)}.` : ""}`,
        facts: { faltan: g.nextTier.missing, extra: g.nextTier.bonusApyPct },
        cta: { label: "Ver mi racha", href: "/crecer#rachas" },
      });
    }
    if (g.status === "activa" && g.progress >= COACH_RULES.goalNearAt && g.progress < 1) {
      out.push({
        kind: "meta_cerca", goalId: g.goalId,
        title: `Ya llevas el ${pctOf(g.progress)} % de "${g.name}"`,
        text: `Vas muy bien. Si retiras antes de la fecha pierdes el rendimiento; si sigues, te lo llevas completo.`,
        facts: { progreso: pctOf(g.progress) },
        cta: { label: "Ver alcancía", href },
      });
    }
    if (g.status === "cumplida" && g.natillera) {
      out.push({
        kind: "celebrar", goalId: g.goalId,
        title: `¡"${g.name}" está lista!`,
        text: `El grupo completó ${g.natillera.completeMonths} meses a tiempo. Ya puedes recibir tu natillera con todo su rendimiento.`,
        facts: { meses: g.natillera.completeMonths },
        cta: { label: "Recibir mi natillera", href },
      });
    }
  }
  // Solo avisamos del crédito cuando hay algo que hacer: ya puede pedirlo, o le falta poco.
  if (input.credit && (input.credit.state === "listo" || input.credit.state === "no_elegible")) {
    out.push({
      kind: "credito",
      title: input.credit.title,
      text: input.credit.text,
      facts: input.credit.facts,
      cta: { label: input.credit.state === "listo" ? "Ver mi crédito" : "Ver qué me falta", href: "/credito" },
    });
  }
  if (input.prize && !input.prize.optedIn) {
    out.push({
      kind: "premio",
      title: "Participa gratis en el sorteo del ciclo",
      text: `El premio de este ciclo va en ${formatMoney(input.prize.pot)}. Tu ahorro te da boletos y nunca lo arriesgas: el premio sale del pozo de constancia.`,
      facts: { premio: formatMoney(input.prize.pot) },
      cta: { label: "Quiero participar", href: "/crecer#premios" },
    });
  }
  if (input.lastBonus) {
    const kind = input.lastBonus.kind === "racha" ? "bono de racha" : input.lastBonus.kind === "grupo" ? "bono de grupo" : "premio";
    out.push({
      kind: "celebrar",
      title: `Recibiste ${formatMoney(input.lastBonus.amount)} de ${kind}`,
      text: `Entró a "${input.lastBonus.goalName}" el ${fmtShortDate(input.lastBonus.date)}. Lo pagó el pozo de constancia, no tu bolsillo.`,
      facts: { monto: formatMoney(input.lastBonus.amount) },
      cta: { label: "Ver lo recibido", href: "/crecer#recibido" },
    });
  }
  return out
    .map((n) => ({ ...n, priority: COACH_RULES.priority[n.kind] }))
    .sort((a, b) => b.priority - a.priority || (a.goalId ?? "").localeCompare(b.goalId ?? ""));
};

/** Todas las cifras que un mensaje puede mostrar (para validar el texto de la IA). */
export const nudgeNumbers = (n: Nudge): string[] => {
  const found = `${n.title} ${n.text}`.match(/\d[\d.,]*/g) ?? [];
  return [...Object.values(n.facts).map(String), ...found];
};
