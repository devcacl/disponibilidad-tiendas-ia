# Spec: Disponibilidad de tiendas con asistente de IA

## Para quién y para qué
- **Usuario:** persona de operaciones que vigila la disponibilidad de tiendas.
- **Dolor:** hoy tiene 201 CSV en formato ancho (una columna por cada 10 s) que no se pueden leer a simple vista.
- **Decisión que apoya:** si una caída de visibilidad fue normal o merece investigarse, y cuándo ocurrió.

## Lo que dicen los datos (perfilado)
- Una métrica: `synthetic_monitoring_visible_stores`, una muestra cada 10 s.
- Periodo: 2026-02-01 06:11 a 2026-02-11 15:00, hora Colombia (GMT-5, viene en cada encabezado).
- 201 archivos, 69.128 celdas, 67.141 instantes únicos. Los solapes nunca traen valores distintos.
- Sin monitoreo cada noche de ~00:06 a ~06:11. Seis huecos diurnos de 1 a 60 min.
- **No permiten:** desglose por tienda o ciudad, estado online/offline por tienda, causas. La unidad exacta de la métrica no está documentada: se muestra como "tiendas visibles (métrica de monitoreo)".

## Entregables del caso
| Entregable | Estado |
|---|---|
| Dashboard con gráficos, tabla, métricas y filtros | pendiente |
| Chatbot que responde sobre los datos del dashboard | pendiente |
| Web desplegada | pendiente |
| Repositorio en GitHub | pendiente |
| Presentación: qué IA, cómo y por qué | pendiente |

## Requisitos
- [ ] **R1.** CUANDO se cargan los CSV, EL SISTEMA DEBERÁ unirlos sin duplicar instantes y fallar si un mismo instante trae valores distintos. *Check: `tests/ingest.test.ts`.*
- [ ] **R2.** CUANDO falta un intervalo, EL SISTEMA DEBERÁ mostrar "sin datos", nunca cero ni una línea continua. *Check: test de huecos y gráfico con cortes.*
- [ ] **R3.** El dashboard DEBERÁ mostrar 4 métricas, la serie en un gráfico, una tabla diaria y un filtro por día. *Check: 3 cifras recalculadas con un script independiente.*
- [ ] **R4.** EL SISTEMA DEBERÁ detectar caídas (baja ≥ 10 % frente al valor de 5 minutos antes, entre 08:00 y 23:00) y clasificarlas: **recurrente** si en 3 o más días hay una caída a la misma hora (±10 min), **anormal** en otro caso. *Check: test con caída sintética y con patrón repetido.*
- [ ] **R5.** El chat DEBERÁ responder solo con herramientas que usan los mismos cálculos del dashboard, y decir "no tengo ese dato" ante tienda, ciudad o causa. *Check: `npm run eval`.*
- [ ] **R6.** Los resultados de herramientas DEBERÁN agregarse (minuto, 15 min u hora) para respetar el límite de tamaño. *Check: test de tamaño.*
- [ ] **R8.** CUANDO la persona toca una métrica, EL SISTEMA DEBERÁ abrir el chat y preguntarle a la IA por esa métrica. *Check: prueba manual en la demo.*
- [ ] **R9.** CUANDO se pregunta por una caída, EL SISTEMA DEBERÁ poder compararla con el mismo momento de los otros días (ventana de 5 minutos: 2,5 antes y 2,5 después), entregando ya calculados el valor típico, el rango, la desviación y cuántas veces menor es, y presentar cualquier explicación como hipótesis, nunca como causa. *Check: test de `compareSameTime` y caso de evaluación.*
- [ ] **R10.** Las respuestas del chat DEBERÁN mostrarse como texto plano, sin marcas de markdown. *Check: test.*
- [ ] **R7.** Desde una caída anormal, la persona DEBERÁ poder proponer una alerta; solo al aprobarla se avisa por Telegram. *Check: test de aprobación.*

## Analítica
- **Pregunta de la primera pantalla:** ¿cómo se comportó la visibilidad de tiendas y cuándo hubo caídas anormales?
- **Métricas:**
  1. Pico del periodo: máximo valor observado, con fecha y hora.
  2. Pico diario promedio: promedio de los máximos de cada día completo, y hora típica del pico.
  3. Caídas anormales: número de eventos según R4 (caídas consecutivas se agrupan en un evento). Las recurrentes (p. ej. 22:05 y 22:35 cada noche) se muestran aparte como patrón, sin afirmar su causa.
  4. Cobertura: muestras presentes ÷ muestras esperadas entre 06:12 y 00:00.
- **Anomalía:** R4. Umbral, ventana y regla de recurrencia son supuestos explícitos y configurables.
- **Hallazgo del perfilado:** 24 caídas; 14 recurrentes (cerca de las 22:05 y 22:35) y 10 anormales. La mayor: 2026-02-10 15:24, −57,5 % en hora pico.

## Fuera de alcance
- Desglose por tienda o ciudad: no viene en los datos.
- Causas de las caídas: los datos muestran qué pasó, no por qué.
- Predicción del futuro: 10 días no alcanzan para validarla.
- Carga de datos nuevos desde la web: requiere almacenamiento y validación de archivos externos; queda como siguiente paso (la carga ya es una función pura en `lib/ingest.ts`).

## Supuestos
- La métrica es un agregado de visibilidad; no se afirma que sean tiendas únicas.
- El repositorio guarda la serie unida en JSON, no los CSV originales.
