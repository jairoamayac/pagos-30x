/**
 * Cliente mínimo de un modelo de lenguaje. Proveedor intercambiable (puerto).
 *
 * Proveedores: Gemini (plan gratis de Google AI Studio) y Claude (Anthropic).
 * Se elige con AI_PROVIDER; si no se define, se usa el primero que tenga llave (Gemini, luego Claude).
 * Sin llave, todo funciona con reglas y plantillas: la IA solo redacta, nunca decide.
 */
export interface LlmClient {
  readonly model: string;
  completeJson(system: string, user: string, maxTokens?: number): Promise<string>;
}

/** Recorta el primer objeto JSON del texto del modelo. Si no hay, lanza y el llamador usa la plantilla. */
export const extractJson = (text: string): string => {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("La respuesta no trae JSON");
  return text.slice(start, end + 1);
};

/** fetch con tiempo máximo: si el proveedor tarda, se corta y queda la plantilla. */
const postJson = async (url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<unknown> => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "POST", signal: ctrl.signal, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`LLM ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
};

export class AnthropicClient implements LlmClient {
  constructor(
    private apiKey: string,
    readonly model: string = process.env.AI_MODEL || "claude-haiku-5-5",
    private timeoutMs = 12_000,
    /** Vacío en AI_EFFORT = no enviar el parámetro (para modelos que no lo aceptan). */
    private effort: string = process.env.AI_EFFORT ?? "low",
  ) {}

  async completeJson(system: string, user: string, maxTokens = 800): Promise<string> {
    // Sin `temperature`: los modelos Claude 5 la rechazan. El determinismo viene de las reglas, la validación
    // de cifras y la plantilla de respaldo. `effort: low` mantiene cortas estas respuestas de JSON pequeño.
    const body = (await postJson(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
      {
        model: this.model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: user }],
        ...(this.effort ? { output_config: { effort: this.effort } } : {}),
      },
      this.timeoutMs,
    )) as { content: { type: string; text?: string }[] };
    return extractJson(body.content.find((c) => c.type === "text")?.text ?? "");
  }
}

type GeminiResponse = {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
};

/**
 * Gemini por REST (generateContent). La llave va en la cabecera, nunca en la URL, para que no quede en logs.
 * El plan gratis solo aplica si la llave sale de un proyecto de Google Cloud SIN facturación.
 */
export class GeminiClient implements LlmClient {
  constructor(
    private apiKey: string,
    readonly model: string = process.env.GEMINI_MODEL || "gemini-flash-latest",
    private timeoutMs = 15_000,
  ) {}

  async completeJson(system: string, user: string, maxTokens = 800): Promise<string> {
    const body = (await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
      { "x-goog-api-key": this.apiKey },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        // Los modelos Flash razonan antes de responder y ese razonamiento cuenta dentro del tope de salida.
        // Con el margen extra, un JSON corto no se queda a medias; si igual se corta, se usa la plantilla.
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: maxTokens + 2048 },
      },
      this.timeoutMs,
    )) as GeminiResponse;
    const candidate = body.candidates?.[0];
    if (candidate?.finishReason === "MAX_TOKENS") throw new Error("Respuesta cortada por el tope de tokens");
    const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    return extractJson(text);
  }
}

export type AiProvider = "gemini" | "anthropic" | "none";

/** Proveedor activo: AI_PROVIDER manda; si no está, el primero con llave. */
export const pickProvider = (env: Record<string, string | undefined> = process.env): AiProvider => {
  const forced = env.AI_PROVIDER?.trim().toLowerCase();
  if (forced === "none" || forced === "off") return "none";
  if (forced === "gemini") return env.GEMINI_API_KEY ? "gemini" : "none";
  if (forced === "anthropic" || forced === "claude") return env.ANTHROPIC_API_KEY ? "anthropic" : "none";
  if (env.GEMINI_API_KEY) return "gemini";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  return "none";
};

export const llmFromEnv = (env: Record<string, string | undefined> = process.env): LlmClient | undefined => {
  switch (pickProvider(env)) {
    case "gemini":
      return new GeminiClient(env.GEMINI_API_KEY!, env.GEMINI_MODEL || undefined);
    case "anthropic":
      return new AnthropicClient(env.ANTHROPIC_API_KEY!, env.AI_MODEL || undefined);
    default:
      return undefined;
  }
};
