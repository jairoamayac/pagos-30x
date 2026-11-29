# Pasaporte Financiero · documentación técnica y de negocio

Prototipo para belo. Hackathon 30x, reto **Plata sin fronteras**. Funciona con **datos simulados**: no usa datos reales ni mueve plata real.

## 1. Resumen

**Problema.** Sin historial no hay crédito, y sin crédito no hay historial. El migrante empieza de cero en cada país, y un banco no puede verificar un PDF ni un pantallazo.

**Solución.** Dentro de belo, la persona ahorra en una alcancía con rendimiento, convierte esa constancia en su primer microcrédito y se lleva a cualquier banco de la región un **extracto verificable firmado por belo**. Si alguien cambia un número, la verificación dice **Alterado**.

**Por qué belo.** Ya se presenta como "tu pasaporte financiero", ya tiene Alcancías y dijo en el reto que el crédito está en sus planes. El prototipo se apoya en lo que belo ya tiene.

**Estado.** Next.js desplegado en Google Cloud Run, 43 pruebas automáticas, contrato del registro probado con Foundry, IA opcional con respaldo determinístico. Dos personas de demo: María (peruana en Bogotá, guion completo) y Jairo (venezolano en Bogotá, natillera en cuatro países y fondo en dólares).

## 2. Producto

| Pieza | Qué hace la persona | Regla clave |
|---|---|---|
| **Alcancías** | Ahorra con meta, fecha y aporte programado, en pesos digitales (COLt) o dólares digitales (USDC o USDT). | Cada aporte a tiempo suma al historial. El rendimiento es simulado y no suma al puntaje. |
| **Crédito constructor** | Pide su primer microcrédito. El monto queda bloqueado en un ahorro a su nombre y se libera al pagar. | 8 aportes a tiempo y 85 % de puntualidad. Máximo 1,5 veces el ingreso mensual. Tarifa del 3 %. belo no arriesga plata. |
| **Extracto verificable** | Elige qué datos compartir, con qué banco y por cuánto tiempo (1 a 90 días). Puede revocarlo. | Firma Ed25519. El banco ve Auténtico, Alterado, Vencido, Revocado o No registrado. |

**Puntaje con fórmula pública** (`FORMULA_VERSION`): ingresos constantes 25, aportes 25, cuotas 25, antigüedad 15, pagos recurrentes 10, y −5 por cada flujo de plata circular (máximo −15). Niveles: Empezando, Constante, Listo para crédito (60 a 79) e Historial sólido (80 o más). La IA lo explica, nunca lo calcula.

**Crecer: que el ahorro no se abandone.** Incentivos diseñados para que **seguir pague más que pausar y pausar más que retirar**, y la pantalla "Qué te conviene" lo muestra con cifras:

- **Agente de rendimiento:** compara redes de la misma moneda y propone la de mayor ganancia neta, solo dentro del mandato que la persona aprobó. Cada cambio se confirma.
- **Rachas:** 4, 8 y 12 aportes seguidos suben la tasa +0,25 %, +0,5 % y +1 %.
- **Pozo de constancia:** quien retira antes recupera su capital; su rendimiento va al pozo (60 % bonos, 40 % sorteo). belo no pone plata.
- **Ahorro con premios:** un boleto por cada $100.000, sorteo con compromiso y revelación que cualquiera verifica.
- **Natillera digital:** si todo el grupo aporta a tiempo en el mes, todos ganan +1 % anual extra.

**Comité de IA.** Tres jurados (constancia, fraude y contexto migrante) revisan el historial a ciegas y votan; la mayoría de 2 de 3 da una opinión con razones que puede ir firmada en el extracto. La persona puede apelar un movimiento mal clasificado: el comité propone y ella confirma. **Opina, no decide.** Detalle en [`comite-ia.md`](comite-ia.md).

## 3. Arquitectura

TypeScript estricto con **puertos y adaptadores**: el núcleo no conoce frameworks ni proveedores, así que belo puede cambiar los datos simulados por su API interna sin tocar las reglas.

```mermaid
flowchart LR
  UI[Pantallas] --> H[handlers: Zod, sesión, límites]
  H --> APP[PassportApp: casos de uso]
  APP --> DOM[Dominio puro]
  APP --> ATT[Extracto: firma y verificación]
  APP --> AI[AiService: nunca lanza]
  APP --> BP[BeloPort] --> MOCK[Datos simulados hoy, API de belo mañana]
  APP --> AP[AnchorPort] --> REG[Memoria o PassportAnchor.sol]
  AI --> LLM[Gemini o Claude, opcional]
```

| Capa | Ruta | Responsabilidad |
|---|---|---|
| Pantallas y rutas | `src/ui`, `app/` | Mostrar y pedir confirmación. Las rutas solo delegan. |
| Handlers | `src/server/handlers.ts` | Validan con Zod, filtran por usuario, limitan solicitudes. |
| Casos de uso | `src/server/app.ts` | Orquestan dominio, puertos, IA y extracto. |
| Dominio | `src/domain` | Reglas puras sin I/O: alcancías, crédito, puntaje, rendimiento, incentivos, agente, sorteo. |
| Extracto | `src/attestation` | Divulgación selectiva, forma canónica, firma y verificación. |
| IA | `src/ai` | Reglas que mandan, cliente del modelo, comité. |

**Patrones:** Strategy para fórmula y reglas por país, máquinas de estado (alcancía, crédito, extracto), snapshot inmutable, Builder para el extracto y capa anticorrupción para la salida de la IA. **Montos** siempre en enteros de centavos, para no perder plata en redondeos.

**El extracto, paso a paso:** campos elegidos → forma canónica → firma Ed25519 de belo → huella SHA-256 con sal registrada con su vencimiento → QR al portal del banco, que verifica firma, huella y registro.

## 4. IA con intención

**Las reglas deciden; la IA redacta, explica y opina.**

| Uso | Lo decide la regla | Lo hace la IA |
|---|---|---|
| Puntaje | Toda la fórmula | Explicarlo en lenguaje claro |
| Movimientos dudosos | Lo que es seguro | Proponer categoría solo para lo dudoso |
| Coach | Qué mensaje y con qué cifras | Redactarlo con calidez |
| Resumen para el banco | Que el extracto sea auténtico | Resumir en español o portugués, sin recomendar |
| Comité | Puntaje y elegibilidad no cambian | Opinar con razones |

**Barandas:** datos aislados en `<datos>`, salida JSON validada con Zod y `numbersAreAllowed`, que rechaza cifras que no vengan de las reglas. Si el modelo falla o inventa, queda el texto de la regla. La IA no tiene herramientas para mover plata. **Proveedores:** el cliente es un puerto con dos adaptadores, Gemini (plan gratis) y Claude; `AI_PROVIDER` elige. Sin llave, la app funciona completa.

## 5. Seguridad y cumplimiento

| Riesgo | Control |
|---|---|
| Llave de firma expuesta | Solo en el servidor (`BELO_SIGNING_KEY_PEM`), nunca en cliente, logs ni repo. En producción, KMS o HSM. |
| Datos personales en red pública | Al registro solo van huellas con sal y fechas. |
| Abuso | Límite de solicitudes, 32 KB por solicitud, ids de 128 bits, CSP y HSTS, cookie HttpOnly. |
| Acciones sin consentimiento | Toda acción con plata o datos termina en una pantalla de confirmación. |

**Reglas del reto, por diseño:** solo datos simulados; ningún agente mueve plata solo; el crédito lo otorga belo o un aliado con licencia y el consentimiento queda registrado. Los sorteos con premio son demostración: en producción requieren autorización del regulador (Coljuegos en Colombia). Los datos seguirían la ley de cada país (en Colombia, Leyes 1581 de 2012 y 1266 de 2008). La persona nunca ve "blockchain", "hash" ni "stablecoin".

## 6. Qué es real y qué es simulado

| Componente | Hoy | En producción |
|---|---|---|
| Datos de la persona | Semilla simulada (María y Jairo) | API interna de belo vía `BeloPort` |
| Firma del extracto | Ed25519 real | La misma, con llave en KMS |
| Registro de huellas | Memoria; contrato probado contra anvil | Red pública o registro de belo |
| Tasas | Catálogo con fuente y fecha (DeFiLlama 29 nov 2026; COLt de belo 28 nov 2026) | Tasas de los proveedores de belo |
| Tipo de cambio | Tasas fijas de demostración | TRM oficial y proveedores de belo |
| IA | Gemini o Claude, opcional | Igual, con evaluación de prompts |
| Sorteo | Compromiso y revelación local | Más aleatoriedad pública (drand) |

## 7. Modelo de negocio

| Vía | Cómo gana belo | Cuándo |
|---|---|---|
| Retención y saldo | Las alcancías dejan saldo en belo y suben el uso de dólares digitales; quien construye historial ahí no se va. | Desde el inicio |
| Tarifa del microcrédito | Tarifa baja con riesgo casi nulo, porque el monto queda bloqueado. | Cuando belo pueda prestar, solo o con un aliado con licencia |
| Verificación para entidades | El banco paga por verificar o consultar vía API, con consentimiento. | Con bancos aliados |

La persona **nunca** paga por su extracto: es lo que la trae y la retiene. **Camino a producción:** (1) extracto con QR, sin integrar bancos; (2) finanzas abiertas, el banco consulta con permiso; (3) belo reporta a las centrales de riesgo de cada país. **Para integrarlo**, belo implementa `BeloPort` contra su API (saldo, movimientos, belotag, apartados), lleva la llave a su KMS y elige el registro; el dominio se reutiliza tal cual.

## 8. Cómo correrlo

```bash
npm install && cp .env.example .env.local && npm run keys   # pegar la llave en .env.local
npm run dev        # http://localhost:3000
npm test           # 43 pruebas del núcleo
```

La prueba principal recorre el guion de María de punta a punta (alcancía, crédito, puntaje cerca de 76, extracto **Auténtico**, edición **Alterado**, revocación). Otras cubren a Jairo (agente, natillera, sorteo verificable), el comité, la plata circular y el cliente de IA. Despliegue automático a Cloud Run en cada push a `main`, con secretos en Secret Manager.

## 9. Hoja de ruta

1. Interfaz integrada a la app de belo, como un apartado más.
2. Contrato en Base Sepolia (`ANCHOR_MODE=evm`) para verificar contra un registro público.
3. Llave de IA en Cloud Run, para que la demo muestre "Explicado por IA".
4. Tasas en vivo y TRM oficial, con el catálogo actual como respaldo.
5. Aleatoriedad pública (drand) en el sorteo y estado persistente (Postgres).

**Fuera de alcance:** crédito con garantía en dólares (siguiente fase), DeFi real, KYC real, integración real con belo y agentes autónomos.
