# Disponibilidad de tiendas · Dashboard con IA

Dashboard de la disponibilidad histórica de tiendas visibles, con **Rappid**, un asistente que responde preguntas sobre esos datos en lenguaje natural.

- **App:** https://disponibilidad-tiendas-ia.vercel.app
- **Presentación:** https://disponibilidad-tiendas-ia.vercel.app/presentacion.html
- **Repositorio:** https://github.com/devcacl/disponibilidad-tiendas-ia

> Prototipo para la prueba técnica AI Interns. No es un producto oficial de Rappi.

## El problema

Los datos llegan en 201 archivos CSV de monitoreo: muestras cada 10 segundos, archivos que se solapan, huecos en la noche y ninguna separación por tienda ni por ciudad. Así es difícil saber cuándo cayó la disponibilidad, cuánto cayó y si es algo normal.

## La solución

1. **Pipeline de datos:** lee los 201 archivos, los une en una sola serie, quita los duplicados, revisa conflictos y deja marcado dónde falta dato.
2. **Dashboard:** métricas principales, gráfico por día y por hora, caídas detectadas (separando las recurrentes de las anormales), resumen por día y calidad de los datos.
3. **Rappid:** responde preguntas como "¿cuál fue la peor caída?" o "¿qué pasó el 10 de febrero a las 15:30 frente a otros días?". El modelo elige qué función usar y **el código hace el cálculo**: la IA no inventa cifras.

## Hallazgos principales

- **10 de febrero, de 15:15 a 16:45:** la disponibilidad cayó **57 %** frente a la misma hora de los otros días. Se recuperó hacia las 17:30.
- **8 de febrero:** caída del 40 % a las 18:30 y, después, un hueco del monitoreo de 19:15 a 19:45.
- **Caídas recurrentes** casi todos los días a las 22:05 y a las 22:35, de 12,5 % en promedio. Parecen un proceso programado, no un incidente.
- **Pico del periodo:** 6.198.472 tiendas visibles el 6 de febrero a las 16:01. La hora típica del pico es las 15:00.
- **Cobertura del 99,3 %** en horario diurno. La pausa nocturna (≈00:06 a 06:11) es un hueco del monitoreo, no una disponibilidad de cero.

## Calidad de los datos

| Indicador | Valor |
|---|---|
| Archivos leídos | 201 (1 ignorado) |
| Celdas leídas | 69.128 |
| Muestras únicas | 67.141 |
| Celdas solapadas entre archivos | 1.987 |
| Conflictos (mismo instante, valores distintos) | 0 |
| Instantes sin dato | 22.432 |
| Ceros | 6 (solo en los bordes de la pausa nocturna) |

"Sin dato" y "cero" se tratan como cosas distintas en todo el sistema.

## Cómo funciona Rappid

- **Herramientas:** resumen del periodo, estadísticas por día, serie por intervalos, caídas, huecos, calidad de datos, comparación con la misma hora de otros días y propuesta de alerta.
- **Verificación de cifras:** cada número de la respuesta se compara con los datos que devolvieron las herramientas. Si hay uno sin respaldo, se marca.
- **Dice cuando no sabe:** si preguntan por una causa, una tienda o una ciudad, responde que los datos no lo incluyen.
- **Aprobación humana:** propone acciones como "avísame si se repite", pero no ejecuta nada sin que una persona lo apruebe.
- **Traza y costo:** cada respuesta muestra qué herramientas usó, cuántos tokens consumió y cuánto costó.
- **Modelos:** Claude Sonnet 5.6 por defecto y Claude Opus 5.6 para "Analizar a fondo", con respaldo si un modelo falla.
- **Alertas al responsable por Telegram:** avisa cuando un modelo falla, cuando se usa el respaldo, cuando hay cifras sin respaldo, cuando el costo sube o cuando se aprueba una regla.
- **MCP:** las mismas herramientas se pueden usar desde asistentes externos. Viene cerrado por defecto y pide un token.

## Arquitectura

```
CSV (201 archivos)
   → lib/ingest.ts            unión, deduplicación, grilla de 10 s, reporte de calidad
   → data/*.json
   → lib/calculations.ts      todas las métricas (una sola fuente de verdad)
   → dashboard · agente (lib/tools.ts) · servidor MCP · Telegram
```

- **Stack:** Next.js, React, TypeScript, Tailwind, Recharts, zod y AI SDK.
- **Despliegue:** Vercel (funciones serverless).
- **Auditoría (opcional):** Supabase registra cada respuesta y cada decisión. La app funciona sin Supabase.

## Cómo correrlo

```sh
npm install
cp .env.example .env.local      # agrega ANTHROPIC_API_KEY
npm run dev                     # http://localhost:3000
```

Para regenerar los datos desde la carpeta de CSV:

```sh
npm run build-data -- "<carpeta-con-los-csv>"
```

## Calidad y evaluación

```sh
npm run lint && npm run typecheck && npm test && npm run build
npm run eval
```

- **33 pruebas automáticas:** ingesta, cálculos, agente, canales y MCP. No gastan crédito.
- **Evaluación con 9 preguntas difíciles:** dato directo, mayor incidente, misma hora en otros días, dato faltante, causa que no se puede probar, hueco que no es cero, pregunta fuera de tema, intento de manipulación y acción que requiere aprobación. **Resultado: 9 de 9.** Un caso fallaba a veces porque el modelo calculaba por su cuenta una cifra (la mitad de la ventana de comparación) y el verificador la marcaba. No se aflojó el verificador: la herramienta ahora entrega esas cifras ya calculadas.
- **Costo medido:** cerca de US$0,015 por pregunta, estimado con precios de lista.
- **CI en GitHub Actions** en cada push.

## Seguridad

- Las claves viven solo en el servidor. Nunca llegan al navegador, a git ni a los logs.
- Todas las entradas se validan con zod.
- El texto de la IA se muestra como texto, nunca como HTML.
- Telegram responde solo al responsable configurado.

## Límites

- El verificador avisa si una cifra no tiene respaldo, pero no prueba que se haya usado con el sentido correcto.
- Los datos no traen tienda, ciudad ni causa, así que Rappid no puede explicar por qué ocurrió una caída.
- Las reglas de alerta aprobadas se activarán cuando haya datos en vivo.
- El fin de semana parece ≈5 % más bajo, pero la muestra es pequeña y no se afirma.

## Siguiente paso

- Conectar datos en vivo.
- Automatizar las alertas con n8n.
- Separar los datos por tienda y por ciudad para poder explicar las caídas.

## Uso de IA

| Herramienta | Para qué la usé | Por qué |
|---|---|---|
| **Claude Code** (modelo Claude Opus 5.5) | Asistente de programación: escribir código, pruebas y documentación a partir de mis instrucciones. | Permite trabajar por tareas pequeñas y verificar cada paso con pruebas antes de avanzar. |
| **Claude Sonnet 5.6** | El modelo que usa Rappid por defecto para responder. | Buena calidad por su costo y uso confiable de herramientas. |
| **Claude Opus 5.6** | El modo "Analizar a fondo" y el respaldo cuando Sonnet no termina. | Más capacidad para preguntas difíciles, usado solo cuando hace falta. |
| **ChatGPT** | Crear la imagen de la mascota Rappid. | Generación de imágenes rápida para darle identidad al asistente. |

**Cómo trabajé con la IA:**

- **Yo planifiqué y decidí:** el alcance, la arquitectura, qué modelos usar, las reglas del agente y qué entraba y qué no.
- **Yo escribí las instrucciones (prompts)** para el asistente de programación y definí las reglas que sigue Rappid.
- **Ideas y creatividad:** la mascota Rappid y su nombre, el diseño del dashboard, las tarjetas que le preguntan a la IA y la función "Avísame si se repite".
- **Revisé y validé:** cada cambio pasó por lint, verificación de tipos, pruebas automáticas y la evaluación de 9 preguntas antes de subirlo. Cuando una propuesta de la IA no me convencía, la cambié o la descarté.
- **Primero la especificación:** escribí `docs/spec.md` antes del código y lo actualicé cuando cambió algo.

La IA aceleró el trabajo; la dirección y las decisiones fueron mías.
