# CLAUDE.md · Pasaporte Financiero (prototipo para belo)

Contexto permanente del proyecto. Léelo completo antes de cambiar código.

## 1. Qué es y para qué

**Hackathon 30x, reto "Plata sin fronteras" (sponsor: belo).** Entregables: pitch, demo en vivo y repositorio público. Se evalúa: impacto en el reto (30 %), innovación y uso intencional de IA (20 %), viabilidad técnica de punta a punta (20 %), viabilidad de implementación para belo (20 %) y presentación (10 %).

**En una frase:** dentro de belo, la persona sin historial ahorra en una alcancía con rendimiento, convierte ese ahorro en su primer microcrédito y se lleva a cualquier banco de la región un extracto verificable, firmado por belo, de sus pagos, ingresos y ahorro.

**Problema:** sin historial no hay crédito, y sin crédito no hay historial. El migrante además empieza de cero en cada país: su historial no cruza fronteras. Los bancos no pueden verificar un PDF ni un pantallazo.

**Usuaria de la demo:** María (@maria.lima), 31 años, peruana en Bogotá, independiente, le manda plata a su familia en Lima cada mes. Quiere un crédito y los bancos le dicen que no tiene historial en Colombia.

**Segundo perfil:** Jairo (@jairo.bog), venezolano en Bogotá, con familia en Venezuela. Ahorra en pesos en la "Natillera de diciembre" con su mamá y su hermano en Venezuela, Emanuel en Bogotá y amigos en Buenos Aires y São Paulo, y tiene un fondo en dólares digitales. Se elige con el selector María / Jairo de Inicio (cookie `demo_profile`). María sigue siendo el perfil por defecto y su guion no cambia.

## 2. Producto: tres niveles + extracto

1. **Alcancías (ahorro con rendimiento).** Nombre, monto, fecha y aporte programado (semanal, quincenal o mensual). La persona lo configura y lo puede pausar. Cada aporte a tiempo suma al historial. Usamos "Alcancías" porque belo ya tiene esa función en su app. La persona elige dónde se guarda el ahorro: **COLt** (pesos digitales, 14,24 % anual que mostraba la app de belo en Colombia el 28 nov 2026) o **dólares digitales** (USDC o USDT en Base, Arbitrum, Polygon, Stellar o Tron, con tasas públicas reales de DeFiLlama al 29 nov 2026; USDC arranca en Aave sobre Base, 4,22 %). También hay opciones en moneda local para AR, BR, CL y PE. El catálogo con fuente y fecha está en `VENUES` (`src/domain/venues.ts`). El rendimiento es simulado, variable y no garantizado (`YIELD_RULES` en `src/domain/yield.ts`). **No suma al puntaje** y **la alcancía bloqueada del crédito constructor no genera rendimiento**, para que belo siga sin arriesgar plata.
2. **Crédito constructor.** Se habilita con 8 aportes a tiempo y al menos 85 % de puntualidad. El monto queda bloqueado en un ahorro a nombre de la persona; ella paga cuotas mensuales (tarifa del 3 %) y al terminar se libera el ahorro. Belo no arriesga plata. Primer crédito: máximo 1,5 veces el ingreso mensual promedio.
3. **Crédito con garantía en dólares.** Solo va en el pitch como siguiente fase. **No implementar.**
4. **Extracto verificable.** La persona elige qué datos compartir, con qué banco y por cuánto tiempo (1 a 90 días), y puede revocarlo. Belo lo firma (Ed25519) y ancla su huella (SHA-256 con sal) en un registro público. El banco verifica y ve uno de cinco estados: **Auténtico, Alterado, Vencido, Revocado o No registrado**.

### 2.1 Crecer: agente de rendimiento y mecanismos para mantener el ahorro

Pestaña **Crecer** y tarjeta **Tu agente** en cada alcancía. Todo es determinístico y está en `src/domain`; la IA solo redacta.

- **Agente de rendimiento** (`agent.ts`, `venues.ts`): compara opciones de la **misma moneda** (cambio entre redes simulado, con costo estimado) y propone la de mayor ganancia neta hasta la fecha de la meta. Solo propone lo que cabe en el **mandato** que la persona aprueba (riesgo máximo, mejora mínima de tasa, máximo de cambios en 90 días; por defecto riesgo bajo, 0,5 pts, 1 cambio). **Cada cambio pasa por `ConfirmSheet`**: el agente propone, la persona decide.
- **"Qué te conviene"** (`strategyPayoffs` en `incentives.ts`): pagos de seguir, pausar o retirar en la fecha de la meta. Por construcción seguir ≥ pausar ≥ retirar (mejor respuesta), sumando rendimiento, racha, premio esperado y bono de grupo.
- **Rachas con tasa mejor:** 4 aportes seguidos a tiempo = bronce (+0,25 %), 8 = plata (+0,5 %), 12 = oro (+1 %).
- **Pozo de constancia:** quien retira antes de tiempo recupera todo su capital, pero su rendimiento entra al pozo. El pozo paga 60 % en bonos de racha y 40 % en el sorteo. **belo no pone plata.** Ciclos de 28 días.
- **Ahorro con premios:** con consentimiento (`ConfirmSheet`), un boleto por cada $100.000 ahorrados, multiplicado por la racha. Sorteo con compromiso y revelación (`draw.ts`): se publica la huella del número secreto antes y se verifica después. **En producción requiere autorización del regulador de juegos (Coljuegos en Colombia).**
- **Natillera digital** (`natillera.ts`): grupo con meta y fecha; cada mes en que todos aportan a tiempo, el grupo gana +1 % anual extra. Presión social positiva, no castigo.
- **Coach** (`coach.ts` + `AiService.coachMessage`): las reglas deciden qué mensaje mostrar y con qué cifras; la IA lo reescribe, `numbersAreAllowed` lo valida y si falla queda el texto de la regla.

**Puntaje:** fórmula pública y versionada (`FORMULA_VERSION` en `src/domain/passport.ts`). Pesos: ingresos constantes 25, aportes 25, cuotas 25, antigüedad 15, pagos recurrentes 10, y −5 por cada flujo circular (máximo −15). Niveles: Empezando (<35), Constante (<60), Listo para crédito (<80), Historial sólido (≥80). **La IA nunca calcula el puntaje: solo lo explica.**

## 3. Modelo de negocio (para el pitch, no se implementa)

| Vía | Cómo gana belo | Cuándo |
|---|---|---|
| Retención y saldo | Las alcancías con rendimiento (COLt o USDC) dejan saldo en belo y aumentan el uso de dólares digitales; quien construye su historial ahí no se va | Desde el inicio |
| Tarifa del microcrédito | Tarifa baja y riesgo casi nulo, porque el monto queda bloqueado | Cuando belo pueda prestar en cada país, solo o con un aliado con licencia |
| Verificación para entidades | El banco paga por verificar o consultar vía API, siempre con consentimiento | Con bancos aliados |

La persona **nunca** paga por emitir su extracto. Camino a producción: hoy un extracto verificable con QR → después finanzas abiertas (el banco consulta con permiso) → al final, belo reporta a las centrales de riesgo de cada país.

## 4. Reglas del reto (no negociables)

- **Solo datos simulados.** Nunca datos reales de usuarios.
- **Nada de agentes que muevan plata solos** (eso es otro reto, Banca agéntica). Toda acción con plata o datos termina en una pantalla de confirmación (`ConfirmSheet`). La IA propone y explica; la persona decide.
- **No evadir controles regulatorios.** El crédito lo otorga belo o un aliado con licencia; el consentimiento queda registrado. Los sorteos con premio se marcan como demostración: en producción necesitan autorización del regulador de juegos de cada país.
- **El agente de rendimiento nunca mueve plata solo:** propone dentro del mandato aprobado y cada cambio se confirma.

## 5. Arquitectura

Next.js (App Router) + TypeScript estricto. Puertos y adaptadores: el núcleo no conoce frameworks ni proveedores.

```
app/                  Páginas y rutas API DELGADAS. Solo delegan.
  page.tsx …          → importan pantallas de src/ui/screens
  api/**/route.ts     → llaman a handlers.<nombre>(req, params)
src/domain/           Núcleo puro y determinístico. Sin I/O. Aquí viven las reglas.
  types.ts            Entidades. Montos SIEMPRE en enteros de la unidad mínima (centavos).
  goals.ts            Alcancías (en código, "goals"): máquina de estados, puntualidad (1 día de gracia), sugerencia de aporte
  yield.ts            Rendimiento de las alcancías por activo (COLt/USDC), interés compuesto diario, determinístico
  credit.ts           Crédito constructor: elegibilidad (CREDIT_RULES), plan de cuotas, estados
  passport.ts         Señales, detección de plata circular, puntaje y niveles
  venues.ts           Catálogo de opciones de rendimiento (red, tasa, riesgo, fuente, fecha) y optimizador de cambios
  incentives.ts       Rachas, pozo de constancia, boletos, retiro anticipado y pagos de seguir/pausar/retirar
  agent.ts            Vista del agente por alcancía: propuesta, mandato, pagos
  natillera.ts        Natillera digital: integrantes, meses completos, bono de grupo
  coach.ts            Reglas del coach: qué mensaje y con qué cifras
  draw.ts             Sorteo con compromiso y revelación (usa node:crypto: solo servidor, la UI no lo importa)
  util.ts             Fechas, conversión con tasas DEMO, formato, ids de 128 bits
src/ports/            BeloPort (saldo, movimientos, belotag, apartados) y AnchorPort (registro de huellas)
src/adapters/         MockBeloAdapter (María y Jairo, con semilla), demo-seed.ts (alcancías de Jairo), MemoryAnchor, EvmAnchor (viem)
src/attestation/      statement.ts (builder con divulgación selectiva), canonical.ts, signing.ts, verify.ts
src/ai/               rules.ts (mandan sobre la IA), llm.ts (cliente opcional), service.ts (fachada que nunca lanza)
src/server/           app.ts (casos de uso: PassportApp), container.ts (inyección), handlers.ts (HTTP + Zod)
src/ui/               api.ts (cliente), components.tsx, screens/*.tsx
contracts/            PassportAnchor.sol: anchor, revoke, lookup. Solo hashes y fechas.
tests/                node:test con tsx. El flujo completo es la prueba principal.
dev-harness/          Servidor sin Next.js con los mismos handlers y pantallas (npm run demo:offline)
```

**Flujo de una solicitud:** pantalla → `src/ui/api.ts` → `app/api/.../route.ts` → `handlers` (valida con Zod) → `PassportApp` → dominio + puertos.

**Patrones:** puertos y adaptadores, Strategy (reglas y fórmula por país/versión), máquinas de estado (`transitionGoal`, `transitionCredit`), snapshot inmutable, Builder (extracto), capa anticorrupción (la salida de la IA se valida y solo puede reemplazar clasificaciones dudosas).

**Reloj de la demo:** `PassportApp.today()` = `DEMO_START_DATE` + desfase. "+1 sem" y "+4 sem" adelantan el tiempo y ejecutan los aportes programados de todos los perfiles, pagan los bonos de grupo y cierran el ciclo del pozo cada 28 días (sorteo incluido). **Las cuotas NO se pagan solas.**

**Sesión de la demo:** cookie `demo_profile=maria|jairo` (HttpOnly, SameSite=Lax). Solo se aceptan perfiles conocidos; por defecto, María.

## 6. Convenciones

- Interfaz y textos en **español neutro y simple**. Nunca mostrar "blockchain", "hash" ni "stablecoin" a la persona; en el portal del banco sí se muestra la huella técnica.
- Montos en enteros (centavos). Formatear solo en la UI con `formatMoney`.
- Las reglas de negocio van en `src/domain`, nunca en las pantallas ni en los handlers.
- Toda ruta nueva valida con Zod, filtra por el usuario de la sesión y devuelve errores con `DomainError`.
- Los colores salen solo de variables en `app/globals.css` (`--brand`, etc.). No poner colores sueltos en componentes.
- Mobile-first, máximo 440 px. Accesibilidad: contraste AA, botones de al menos 44 px, `aria-*` en barras y anillos.
- No usar el logo ni marcas registradas de belo. Mostrar siempre que es un prototipo con datos simulados.
- Toda acción con plata o datos pasa por `ConfirmSheet`.

## 7. Seguridad

- La llave de firma solo en `BELO_SIGNING_KEY_PEM` (servidor). Nunca en el cliente, en logs ni en el repo. Generarla con `npm run keys`.
- A la cadena solo van hashes con sal y fechas. Nada personal.
- Prompts de IA: los datos del usuario van dentro de `<datos>` y se tratan como datos. Salida en JSON validado con Zod. `numbersAreAllowed` impide cifras inventadas. No se resume un extracto que no es auténtico.
- Rate limit en emisión y verificación, límite de 32 KB por solicitud, ids no adivinables, cabeceras CSP y HSTS en `next.config.mjs`.
- Antes de cada push: revisar que no se suban `.env*` ni `*.pem`.

## 8. Comandos

```bash
npm install
cp .env.example .env.local && npm run keys   # pegar la llave en .env.local
npm run dev            # app en http://localhost:3000
npm test               # pruebas del núcleo (deben pasar siempre)
npm run typecheck
npm run demo:offline   # servidor de pruebas sin Next.js, puerto 3100
```

## 9. Guion de la demo (no romperlo)

Inicio (María, nivel Constante) → nueva alcancía "Portátil, $2.000.000" en pesos digitales (COLt) con aporte sugerido → +4 sem dos veces (8 aportes) → pedir crédito de $500.000 en 3 cuotas → +4 sem y pagar una cuota, dos veces (el puntaje llega a unos 76, "Listo para crédito") → Pasaporte (se ve la alerta del ingreso circular) → Compartir (QR) → portal del banco: **Auténtico** → simular edición: **Alterado** → Mis permisos: revocar.

**Cierre con Jairo (opcional, 1 minuto):** Inicio → selector **Jairo** → **Crecer** (coach, racha, natillera con 6 personas en 4 países, sorteo verificable, pozo) → "Fondo en dólares": el agente propone pasar de Tron a Aave en Arbitrum (+2,15 pts) → revisar y confirmar → +4 sem: la natillera cumple, llega el bono del grupo y aparece el sorteo **Verificado**.

Cualquier cambio debe mantener este guion funcionando. Las pruebas en `tests/core.test.ts` lo cubren (y `tests/agents.test.ts` el flujo de Jairo); si cambias una regla, actualiza la prueba conscientemente.

## 10. Pendientes, por prioridad

Hecho: app en Next.js verificada de punta a punta · paleta oscura con menta tomada de capturas de la app de belo · contrato probado con Foundry y `EvmAnchor` contra anvil · despliegue en Google Cloud Run con deploy automático en cada push a `main` (ver README) · video de respaldo · alcancías con rendimiento · pestaña Crecer (agente de rendimiento entre redes, rachas, pozo de constancia, ahorro con premios, natillera) y perfil de Jairo.

1. Desplegar `PassportAnchor.sol` en Base Sepolia y activar `ANCHOR_MODE=evm` (falta cargar ETH de prueba en la billetera de `.env.local`).
2. Volver a grabar el video de respaldo con las alcancías, la pestaña Crecer y el cierre con Jairo (`~/pagos-30x/video`, fuera del repo).
3. Opcional: actualizar las tasas de `VENUES` el día de la presentación (fuente y fecha quedan en cada opción).
4. Opcional: estado persistente (Postgres) si se quiere más de una instancia en Cloud Run.

## 11. Fuera de alcance

Crédito con garantía en dólares, DeFi real, KYC real, integración real con belo (no hay API pública: todo va por `BeloPort`), agentes autónomos y copy trading.
