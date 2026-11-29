# Guion del pitch · Pasaporte Financiero

Duración total: unos 4 minutos, con el video de 55 s incluido. Pasa de slide con **→** y entra a pantalla completa con **F**.
App en vivo: https://pasaporte-belo-546291204818.us-east1.run.app

---

### 1 · Portada (15 s)
> "Hola, somos Jairo, Emanuel, Santiago y Juan Trejos. Traemos **Pasaporte Financiero**: una función nueva dentro de belo para que tu historial financiero **cruce fronteras contigo**."

### 2 · El problema (25 s)
> "Les presento a María. Es peruana, vive en Bogotá y trabaja por su cuenta. Paga arriendo y le manda plata a su mamá en Lima todos los meses. Va al banco a pedir un crédito y le dicen: *no tienes historial en Colombia*.
> Ese es el círculo: **sin historial no hay crédito, y sin crédito no hay historial**. Y cada vez que un migrante cruza una frontera, vuelve a empezar de cero."

### 3 · Los números (20 s)
> "María no es un caso raro. Uno de cada cuatro adultos en la región no tiene cuenta financiera. Casi 8 millones de venezolanos viven fuera de su país. Y la región recibe más de 160 mil millones de dólares en remesas al año, pero **ningún banco las cuenta como historial**.
> Cuando alguien sí tiene pruebas, son PDF y pantallazos que cualquiera edita. El banco no confía."

### 4 · La solución (25 s)
> "Nuestra solución vive dentro de belo y tiene cuatro piezas.
> Primero, **ahorra con meta**, en las alcancías que belo ya tiene, ahora con rendimiento.
> Con 8 aportes a tiempo se habilita su **crédito constructor**: el monto queda guardado a su nombre y lo paga en cuotas, así que **belo no arriesga plata**.
> Todo eso se vuelve un **pasaporte verificable**, firmado por belo.
> Y **Crecer** hace que el ahorro no se abandone."

### 5 · Demo (60 s · reproduce el video o muestra la app en vivo)
> "Veámoslo." *(Play. El video ya trae la narración. Si muestras la app en vivo, sigue los 5 pasos de la slide.)*
>
> Al terminar: "En menos de un minuto María pasó de *no tienes historial* a un extracto que cualquier banco verifica en segundos."

### 6 · Las teorías (30 s)
> "Nada de esto es intuición. Cada pieza responde a una idea probada.
> **Señalización**, de Spence: una señal vale si es difícil de fingir. Meses de constancia firmados por belo valen; un pantallazo no.
> **Racionamiento de crédito**, de Stiglitz y Weiss: sin información, el banco no presta aunque la persona pague. Nosotros le damos esa información.
> **Aversión a la pérdida** y **compromiso previo**: rachas que no quieres perder y aportes automáticos.
> Y para el comité de IA usamos **jurados a ciegas**, como Kleros."

### 7 · Teoría de juegos (20 s)
> "En Crecer diseñamos los incentivos para que **seguir ahorrando sea siempre la mejor estrategia**. Rachas que suben la tasa, una natillera entre familia y amigos en cuatro países, y un pozo donde quien se retira antes recupera su capital, pero su rendimiento premia a quien sigue. **belo no pone un peso.**"

### 8 · IA con intención (25 s)
> "La IA no es decoración. **Las reglas deciden; la IA explica, revisa y opina.**
> Tres jurados de IA revisan el historial **a ciegas**: constancia, fraude y contexto migrante, el que valora que María le manda plata a su familia cada mes. Votan con razones, la IA no puede inventar cifras y su opinión va **firmada** en el extracto. Nunca mueve plata sola."

### 9 · Confianza técnica (20 s)
> "¿Por qué un banco confía? belo **firma** el extracto y deja su **huella** en un registro público, sin ningún dato personal. Si alguien cambia un solo número, la verificación dice **Alterado**. Y María decide qué comparte, con quién, por cuánto tiempo, y lo revoca cuando quiera."

### 10 · Para belo (20 s)
> "Esto se monta sobre lo que belo ya tiene. Gana por **retención y saldo** desde el primer día, por la **tarifa del microcrédito** con riesgo casi nulo, y por **verificación para bancos**. La persona nunca paga. Para conectarlo se cambia **un solo adaptador**. Está desplegado y tiene 43 pruebas automáticas."

### 11 · Hoja de ruta (15 s)
> "Hoy, un extracto con QR que cualquier banco verifica sin integrarse. Después, finanzas abiertas. Y al final, belo reportando a las centrales de riesgo de cada país."

### 12 · Cierre (10 s)
> "Ahorro que se vuelve crédito, crédito que se vuelve historial, e historial que cualquier banco puede verificar. **Su historial es suyo, y cruza fronteras con ella.** Gracias."

---

## Si preguntan
- **¿Es real?** Prototipo con datos simulados. La firma y la verificación son reales, y está desplegado en Cloud Run.
- **¿Y si la IA se equivoca?** Solo opina. El puntaje sale de una fórmula pública y cada acción la confirma la persona.
- **¿Regulación?** El crédito lo otorga belo o un aliado con licencia. Los sorteos necesitarían autorización de Coljuegos.
- **¿Qué datos van a la red pública?** Solo una huella con sal y fechas. Nada personal.
