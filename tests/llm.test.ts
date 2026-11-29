import { test } from "node:test";
import assert from "node:assert/strict";
import { extractJson, GeminiClient, llmFromEnv, pickProvider } from "../src/ai/llm";

test("proveedor: AI_PROVIDER manda; si no, el primero con llave; sin llave, plantillas", () => {
  assert.equal(pickProvider({}), "none");
  assert.equal(pickProvider({ ANTHROPIC_API_KEY: "a" }), "anthropic");
  assert.equal(pickProvider({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" }), "gemini");
  assert.equal(pickProvider({ AI_PROVIDER: "anthropic", GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" }), "anthropic");
  assert.equal(pickProvider({ AI_PROVIDER: "gemini" }), "none", "forzar un proveedor sin su llave apaga la IA");
  assert.equal(pickProvider({ AI_PROVIDER: "off", GEMINI_API_KEY: "g" }), "none");
  assert.equal(llmFromEnv({ GEMINI_API_KEY: "g", GEMINI_MODEL: "" })?.model, "gemini-flash-latest", "GEMINI_MODEL vacío usa el modelo por defecto");
});

test("extractJson recorta el objeto aunque venga con texto alrededor", () => {
  assert.equal(extractJson('Claro: {"text":"hola"} listo'), '{"text":"hola"}');
  assert.throws(() => extractJson("sin json"));
});

test("Gemini: llave en cabecera, ignora el razonamiento y devuelve el JSON", async (t) => {
  let seen: { url: string; init: RequestInit } | undefined;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    seen = { url, init };
    const body = { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "pensando…", thought: true }, { text: '{"text":"Vas muy bien"}' }] } }] };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  const out = await new GeminiClient("llave-de-prueba", "gemini-flash-latest").completeJson("sistema", "<datos>{}</datos>", 300);
  assert.equal(out, '{"text":"Vas muy bien"}');
  assert.ok(seen && !seen.url.includes("llave-de-prueba"), "la llave no va en la URL");
  assert.equal((seen!.init.headers as Record<string, string>)["x-goog-api-key"], "llave-de-prueba");
  const sent = JSON.parse(String(seen!.init.body));
  assert.equal(sent.generationConfig.responseMimeType, "application/json");
  assert.equal(sent.systemInstruction.parts[0].text, "sistema");
});

test("Gemini: respuesta cortada o error HTTP lanza (y el servicio usa la plantilla)", async (t) => {
  const client = new GeminiClient("k", "m");
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"te' }] } }] }), { status: 200 }));
  await assert.rejects(client.completeJson("s", "u"));
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 429 }));
  await assert.rejects(client.completeJson("s", "u"), /429/);
});
