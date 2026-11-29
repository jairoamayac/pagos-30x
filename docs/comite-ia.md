# Comité de IA · rama `comite-ia`

Guía técnica para revisar e integrar esta rama. Prototipo con **datos simulados**.

## En una frase

Tres jurados de IA revisan el historial de la persona **por separado y a ciegas**, cada uno con una lente distinta, y votan. La mayoría da una **opinión con razones**. Esa opinión se puede llevar **firmada** dentro del extracto que ve el banco. La persona también puede **apelar** un movimiento que no cuenta: el comité revisa su explicación y evidencia, propone, y ella confirma.

**El comité opina, no decide.** El puntaje sigue saliendo de la fórmula pública, la elegibilidad del crédito de `CREDIT_RULES`, y la plata nunca se mueve sola. Así se cumple la regla del reto (nada de agentes que muevan plata) y el mensaje de "IA con intención".

Viene del patrón que probamos en Kept (UBC Hackathon): un consejo de 3 jurados de Grok al estilo Kleros, disparado por un evento, que solo aconseja.

## Por qué

| Criterio del jurado | Qué aporta esta rama |
|---|---|
| Innovación e IA con intención (20 %) | La IA se ve y tiene un papel claro: juzga con lentes distintos, explica, revisa apelaciones. No es un chatbot. |
| Impacto (30 %) | El jurado de **contexto migrante** valora lo que una fórmula tradicional no ve: remesas constantes a la familia y arriendo sin falta. |
| Viabilidad para belo (20 %) | Todo es opinión firmada; las reglas y el consentimiento no cambian. Sin modelo, funciona igual con reglas. |
| Seguridad sin fricción | El jurado de fraude explica la plata que "dio vueltas" y bloquea apelaciones que intentan inflar ingresos. |

## Flujos

### 1. Opinión del comité (pantalla `/comite`)

```
Persona toca "Pedir opinión del comité"
  → POST /api/committee                 (handlers.committee: Zod + rate limit 10/min)
  → PassportApp.reviewCredit(user)      (arma el expediente desde el snapshot)
  → AiService.reviewCredit(...)         (src/ai/committee.ts)
      ├─ Jurado de constancia ┐
      ├─ Jurado de fraude     ├─ en paralelo, sin ver a los otros (Promise.all)
      └─ Jurado de contexto   ┘
  → tallyVotes: mayoría de 2 de 3; si los 3 difieren → "necesita_mas_evidencia"
  → se guarda como la última opinión de la persona (state.committee)
```

### 2. Apelación de un movimiento (pantalla `/apelar`)

```
Movimientos apelables = ingresos que hoy no suman: los que "dieron vueltas"
                        o los que no quedaron como "ingreso".
Persona elige uno, dice qué fue, describe la evidencia
  → POST /api/appeals                   → PassportApp.appeal(): el comité revisa (criterio, fraude, justicia)
  → estado "propuesta": NADA cambia todavía
Persona ve votos y razones
  → POST /api/appeals/:id/resolve { accept, confirmed: true }   (pasa por ConfirmSheet)
  → solo se aplica si el veredicto es "favorable" (lo valida el servidor)
  → state.overrides[txId] = { category, reviewedByAppeal: true }
  → el puntaje se recalcula con la fórmula de siempre
```

### 3. Opinión en el extracto

En `/compartir` aparece el interruptor **"Opinión del comité de IA"** (solo si ya hay una opinión). Si la persona lo activa, `statement.data.comite` lleva el veredicto, el conteo y la razón de cada jurado. Va dentro de lo que firma belo, así que **si alguien cambia un voto, la verificación dice "Alterado"** (hay prueba). El portal del banco (`/verificar/:id`) lo muestra en una tabla.

## Los jurados

| Comité | Jurado | Lente | Regla de respaldo (sin modelo) |
|---|---|---|---|
| Crédito | Constancia | ¿Ingresos y aportes llegan con regularidad? | Regularidad ≥ 80 % y aportes ≥ 85 % → a favor; ≥ 50 % → con reservas |
| Crédito | Fraude | ¿Ingresos inflados, plata que da vueltas? | 0 flujos circulares → a favor; 1 → con reservas; 2+ → en contra |
| Crédito | Contexto migrante | ¿Remesas a la familia y arriendo constantes? | ≥ 4 meses → a favor; ≥ 2 → con reservas |
| Apelación | Criterio | ¿La evidencia muestra que el movimiento es lo que dice la persona? | Evidencia concreta (factura, cuenta de cobro, contrato) → a favor |
| Apelación | Fraude | ¿El cambio podría inflar ingresos? | Si la plata salió de vuelta como "devolución" y la explicación no lo aclara → en contra |
| Apelación | Justicia | ¿Es injusto para la persona no contarlo, o para el banco contarlo? | Evidencia fuerte y sin salida de vuelta → a favor |

## Barandas de seguridad (no quitarlas)

1. **Solo opina.** `CommitteeOpinion.advisory` siempre es `true`. `reviewCredit` no toca puntaje ni elegibilidad (hay prueba).
2. **A ciegas.** Cada jurado recibe solo el expediente; nunca los votos de otros.
3. **Inyección de instrucciones.** El expediente va dentro de `<datos>` y el prompt dice que son solo datos. La explicación de la persona se recorta a 400 caracteres.
4. **Sin cifras inventadas.** Cada razón pasa por `numbersAreAllowed` contra las cifras del expediente. Si falla, vota la regla de respaldo (hay prueba).
5. **Salida validada.** JSON con Zod (`vote` en un enum, `reason` ≤ 400). Si el modelo falla o tarda, vota la regla. **Nunca lanza.**
6. **La persona confirma.** La apelación queda en "propuesta" hasta que ella confirma con `ConfirmSheet`, y el servidor rechaza aplicar si el comité no opinó a favor.
7. **Trazabilidad.** Cada jurado dice si votó la IA o la regla (`source`), y la opinión guarda `promptVersion` y `model`. Todo queda en `state.audit`.
8. **Rate limit.** 10 por minuto para comité y apelaciones (cada consulta llama al modelo 3 veces).

## Archivos

| Archivo | Qué cambió |
|---|---|
| `src/ai/committee.ts` | **Nuevo.** Jurados, reglas de respaldo, `runPanel`, `tallyVotes`, `reviewCredit`, `reviewAppeal` |
| `src/ai/guards.ts` | **Nuevo.** `numbersAreAllowed` salió de `service.ts` para no tener importaciones circulares (se reexporta) |
| `src/ai/service.ts` | `AiService.reviewCredit` y `AiService.reviewAppeal` |
| `src/ai/rules.ts` | Regla nueva: "recarga desde Nequi/Daviplata" → `transferencia_propia` |
| `src/domain/types.ts` | `Transaction.reviewedByAppeal`, campo compartible `"comite"` |
| `src/domain/passport.ts` | `findReturnFor` (extraída) y `findCircularIncome` ignora movimientos con apelación aceptada |
| `src/attestation/statement.ts` | `data.comite` opcional (divulgación selectiva) |
| `src/server/app.ts` | Estado `committee`, `appeals`, `overrides`; casos de uso `reviewCredit`, `appeal`, `resolveAppeal`; `dashboard` devuelve `committee`, `reviewable` y `appeals` |
| `src/server/handlers.ts` | `committee`, `appeal`, `resolveAppeal` con Zod |
| `app/api/committee`, `app/api/appeals`, `app/api/appeals/[id]/resolve` | Rutas delgadas |
| `app/comite`, `app/apelar` + `src/ui/screens/CommitteeScreen.tsx`, `AppealScreen.tsx` | Pantallas nuevas |
| `src/adapters/mock-belo.ts` | Un movimiento nuevo: pago de "Dayana Mora" que llegó como "Recarga desde Nequi" (caso de apelación exitosa) |
| `tests/committee.test.ts` | **Nuevo.** 7 pruebas |

## Cambios de UI/UX

- **Inicio:** un camino de 4 pasos (Ahorra → 8 aportes → Crédito → Comparte) con el paso actual resaltado. La persona sabe dónde va sin leer.
- **Pasaporte:** tarjeta del comité con los 3 votos de un vistazo, y la alerta de plata circular ahora tiene el enlace directo **"¿Fue un pago real? Apelar"**.
- **Crédito:** antes de pedir, se ve la opinión del comité (opcional; aclara que no cambia el cupo).
- **Apelar:** 3 pasos numerados, botones con respuestas típicas ("Fue un pago por mi trabajo") y atajos de evidencia ("Tengo la factura") para no escribir desde cero.
- **Compartir:** el interruptor del comité solo aparece si ya hay opinión.
- **Banco:** sección "Opinión del comité de IA" con la razón de cada jurado.
- Todo con los tokens de `globals.css`, botones de 44 px o más y `aria-*`.

## Guion de demo sugerido (sumar al actual, ~40 s)

1. Pasaporte → **Comité de IA** → "Pedir opinión". Se ven los 3 votos; el de fraude tiene reservas por el ingreso de Juan Pérez.
2. Tocar **Apelar** → elegir **Juan Pérez** → "Fue un pago por mi trabajo", evidencia "Tengo la factura" → el comité **no** opina a favor: el dinero salió de vuelta como "devolución". *La IA también protege al banco.*
3. Volver → elegir **Dayana Mora** ("Recarga desde Nequi") → explicar y "Tengo la factura" → **3 de 3 a favor** → Aplicar → el ingreso promedio sube.
4. Compartir con la **opinión del comité** activada → en el banco aparece firmada; "Simular que alguien edita" → **Alterado**.

El guion original de `CLAUDE.md` no cambia: si no se toca el comité, todo da igual que antes.

## Correrlo

```bash
npm install
npm test               # 20 pruebas (7 nuevas del comité)
npm run typecheck
npm run dev            # http://localhost:3000/comite y /apelar
npm run demo:offline   # sin Next.js, puerto 3100
```

Sin llave de IA (`GEMINI_API_KEY` o `ANTHROPIC_API_KEY`) votan las reglas de respaldo (cada tarjeta dice "Votó la regla de respaldo"). **Para la demo en vivo conviene poner la llave en Cloud Run**, para que se vea "Votó la IA".

## Pendientes para integrar

- [ ] Poner la llave de IA (`gemini-api-key` o `anthropic-api-key`) en Secret Manager y probar los prompts con el modelo real (revisar que las razones no se vayan a plantilla por `numbersAreAllowed`).
- [ ] Evidencia como archivo (foto o PDF) en vez de texto; el jurado de criterio podría leerla con visión. Hoy es texto para no manejar archivos.
- [ ] Guardar `appeals` y `overrides` en base de datos (hoy viven en memoria, como el resto del estado de la demo).
- [ ] Si se quiere, anclar también la huella de cada opinión del comité (como en Kept, donde el veredicto queda en cadena).
- [ ] Revisar con belo si el banco debe ver la opinión cuando el veredicto es "en contra" (hoy la persona decide si la comparte).
