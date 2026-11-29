# Pasaporte Financiero · prototipo para belo

> Hackathon 30x · reto **Plata sin fronteras**. Prototipo con **datos simulados**: no usa datos reales ni mueve plata real.

La persona sin historial ahorra en una alcancía que genera rendimiento (en pesos o dólares digitales), convierte ese ahorro en su primer microcrédito y se lleva a cualquier banco de la región un **extracto verificable firmado por belo** con sus pagos, ingresos y ahorro. El banco lo verifica en segundos; si alguien cambia un número, la verificación dice **Alterado**.

## Correrlo

```bash
npm install
cp .env.example .env.local
npm run keys            # copia la línea BELO_SIGNING_KEY_PEM=... a .env.local
npm run dev             # http://localhost:3000
npm test                # pruebas del núcleo
```

Sin `ANTHROPIC_API_KEY` la app funciona igual: usa reglas y plantillas. Con la llave, la IA clasifica movimientos dudosos y redacta las explicaciones.

## Guion de la demo (3 minutos)

1. **Inicio**: María (@maria.lima, peruana en Bogotá) ya tiene movimientos en belo: nivel "Constante".
2. **Alcancías → Nueva**: "Portátil, $2.000.000", guardada en pesos digitales (COLt). La IA propone el aporte según lo que le queda libre. Confirmar. El ahorro muestra sus rendimientos (simulados, variables, no garantizados).
3. Barra de demo **+4 sem** dos veces: 8 aportes a tiempo.
4. **Crédito**: ya está disponible. Pedir $500.000 en 3 cuotas. Confirmar.
5. **+4 sem** y pagar una cuota, dos veces.
6. **Pasaporte**: el puntaje subió y se ve qué lo explica. Aparece la alerta del ingreso que "dio vueltas".
7. **Compartir**: elegir qué datos, a qué banco y por cuánto tiempo, y autorizar. Sale el QR.
8. **Abrir como lo ve el banco**: **Auténtico**. Luego "Simular que alguien edita un número": **Alterado**.
9. **Mis permisos**: revocar, y el banco ve **Revocado**.

## Comité de IA (rama `comite-ia`)

Tres jurados de IA (constancia, fraude y contexto migrante) revisan el historial a ciegas y votan. Su opinión, con razones, puede ir **firmada** en el extracto que ve el banco. La persona también puede **apelar** un ingreso que no cuenta: el comité revisa su evidencia y propone, y ella confirma. El comité opina, no decide: el puntaje sigue saliendo de la fórmula pública. Detalle técnico en [`docs/comite-ia.md`](docs/comite-ia.md).

## Arquitectura

```
app/                    Next.js: páginas delgadas + rutas API delgadas
src/domain/             Núcleo puro: alcancías y su rendimiento, crédito constructor, pasaporte y puntaje (sin frameworks)
src/ports/              Interfaces: BeloPort, AnchorPort
src/adapters/           MockBeloAdapter (hoy), MemoryAnchor, EvmAnchor (testnet)
src/attestation/        Extracto: builder, canonicalización, SHA-256 + sal, firma Ed25519, verificación
src/ai/                 Reglas → modelo → plantilla. La IA explica, no decide
src/server/             Casos de uso (PassportApp), contenedor y manejadores HTTP con Zod
src/ui/                 Pantallas y componentes (React)
contracts/              PassportAnchor.sol: solo hashes y fechas
tests/                  Pruebas del flujo completo
dev-harness/            Servidor de pruebas sin Next.js (lo usamos para revisar las pantallas)
```

Patrones usados: puertos y adaptadores, Strategy (fórmula versionada), máquinas de estado (meta, crédito, extracto), snapshot inmutable, builder de divulgación selectiva y capa anticorrupción para la salida de la IA.

**Integración con belo:** todo pasa por `BeloPort`. Para conectar la API real se escribe un `BeloApiAdapter` con los mismos métodos y se cambia en `src/server/container.ts`. Nada más se toca.

## Cómo funciona el extracto verificable

1. Se toma una foto del pasaporte y el builder deja solo los datos que la persona eligió.
2. Serialización canónica → `SHA-256(sal + extracto)` → firma Ed25519 con la llave de belo.
3. La huella se ancla en el registro público (`MemoryAnchor` en la demo o el contrato en testnet con `ANCHOR_MODE=evm`). **Ningún dato personal va a la cadena.**
4. El banco recalcula el hash, verifica la firma con la llave pública (`/api/issuer-keys`) y consulta el registro: Auténtico, Alterado, Vencido, Revocado o No registrado.

## Seguridad

- La llave de firma solo vive en variables del servidor (en producción, en un HSM o KMS) y no se sube al repo (`.gitignore` excluye `.env*` y `*.pem`).
- Hay validación con Zod en todas las rutas, límite de tamaño y de frecuencia en emisión y verificación, e ids aleatorios de 128 bits.
- Cabeceras CSP, HSTS, `X-Frame-Options` y `nosniff` (en `next.config.mjs`).
- **IA:** los datos del usuario van dentro de un bloque marcado como "solo datos", la salida es JSON validado, la IA no puede inventar cifras (si lo hace, se usa la plantilla), no tiene herramientas para mover plata y nunca resume un extracto alterado.
- Cada acción con plata o datos pasa por una pantalla de confirmación. Los aportes programados los configura la persona y los puede pausar.
- Los ingresos que entran y salen de vuelta a la misma contraparte en 3 días o menos no cuentan.

## Despliegue (Google Cloud Run)

Demo en línea: https://pasaporte-belo-546291204818.us-east1.run.app

- **Automático:** cada push a `main` corre las pruebas y, si pasan, despliega en Cloud Run (`.github/workflows/deploy.yml`). GitHub entra a Google con Workload Identity Federation: no hay llaves guardadas en el repo ni en GitHub, y solo este repositorio en `main` puede desplegar.
- **Una sola instancia** (`--min-instances 1 --max-instances 1`): el estado de la demo vive en memoria y así se comparte entre todas las rutas.
- **Llave de firma de producción** en Secret Manager (`belo-signing-key`), distinta de la local.
- **Manual**, si hace falta: `gcloud run deploy pasaporte-belo --project pasaporte-belo-30x-demo --region us-east1 --source .` con las mismas opciones del workflow.
- Antes de presentar: abrir la URL y tocar **Reiniciar**.

## Pendientes conocidos

- [ ] `EvmAnchor` está probado contra una red local (anvil); falta desplegar `contracts/PassportAnchor.sol` en Base Sepolia.
- [ ] Las tasas de rendimiento son de demostración (`src/domain/yield.ts`): COLt con la tasa que mostraba la app de belo el 28 nov 2026, USDC con un supuesto.
- [ ] El estado de la demo vive en memoria: se reinicia al redeployar. Para algo persistente, Postgres (Supabase).
- [ ] La sesión es fija (María). En producción, la sesión de belo.
- [ ] Las tasas de cambio son de demostración (`src/domain/util.ts`).
