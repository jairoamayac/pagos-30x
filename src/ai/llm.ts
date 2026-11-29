/**
 * Cliente mínimo de un modelo de lenguaje. Proveedor intercambiable (puerto).
 * Se activa si existe ANTHROPIC_API_KEY; si no, todo funciona con reglas y plantillas.
 */
export interface LlmClient {
  readonly model: string;
  completeJson(system: string, user: string, maxTokens?: number): Promise<string>;
}

export class AnthropicClient implements LlmClient {
  constructor(
    private apiKey: string,
    readonly model: string = process.env.AI_MODEL ?? "claude-haiku-5-5",
    private timeoutMs = 12_000,
    /** Vacío en AI_EFFORT = no enviar el parámetro (para modelos que no lo aceptan). */
    private effort: string = process.env.AI_EFFORT ?? "low",
  ) {}

  async completeJson(system: string, user: string, maxTokens = 800): Promise<string> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
        // Sin `temperature`: los modelos Claude 5 la rechazan. El determinismo viene de las reglas, la validación
        // de cifras y la plantilla de respaldo. `effort: low` mantiene cortas estas respuestas de JSON pequeño.
        body: JSON.stringify({
          model: this.model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content: user }],
          ...(this.effort ? { output_config: { effort: this.effort } } : {}),
        }),
      });
      if (!res.ok) throw new Error(`LLM ${res.status}`);
      const body = (await res.json()) as { content: { type: string; text?: string }[] };
      const text = body.content.find((c) => c.type === "text")?.text ?? "";
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start < 0 || end < start) throw new Error("La respuesta no trae JSON");
      return text.slice(start, end + 1);
    } finally {
      clearTimeout(timer);
    }
  }
}

export const llmFromEnv = (): LlmClient | undefined =>
  process.env.ANTHROPIC_API_KEY ? new AnthropicClient(process.env.ANTHROPIC_API_KEY) : undefined;
