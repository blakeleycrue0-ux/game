# Tareas

Estados: **Pendiente** · **En curso** · **Hecho** (sin prueba específica) · **Probado** (con prueba automática o revisión de capturas) · **Falta pulido** (funciona, pero se nota).

Las tareas terminadas no se borran: cambian de estado.

## Resumen

Primera vertical slice completa: se baja la montaña entera, de la cima a la meta, con teclado o táctil. **Falta probarla en un iPhone y un Mac reales.** Todo se ha comprobado en un contenedor sin tarjeta gráfica, así que no hay medida real de fotogramas por segundo.

## Fase 1 · Base

| Tarea | Estado | Nota |
|---|---|---|
| Proyecto, compilación y archivo único | Probado | `jugar/vertiente.html`, 854 KB |
| Teclado | Probado | |
| Táctil | Probado | iPhone 13 emulado; falta uno real |
| Pausa, reinicio, meta y mejor tiempo | Probado | El guardado del mejor tiempo está Hecho, sin prueba propia |

## Fase 2 · Montaña

| Tarea | Estado | Nota |
|---|---|---|
| Cima, pista principal y meta | Probado | 74 s en piloto automático, sin caídas |
| Variante por el bosque | Probado | 96 s en piloto automático, sin caídas |
| Fuera de pista | Hecho | Nieve más lenta, relieve y pasos entre árboles |
| Saltos de pista | Probado | Entre 0,75 y 1,82 s en el aire |
| Rocas | Falta pulido | Correctas de lejos, simples de cerca |
| Montañas lejanas y cielo | Probado | Revisado en capturas |

## Fase 3 · Bosque

| Tarea | Estado | Nota |
|---|---|---|
| Unos 34.000 árboles, 8 modelos de varias coníferas | Probado | Bosque a ambos lados en cada tramo de 60 m |
| Tres niveles de detalle con fundido | Falta pulido | El fundido usa un punteado visible si te fijas |
| Corteza y ramas con volumen | Falta pulido | Las ramas tocando la cámara se ven oscuras y granuladas |
| Colisión con troncos | Probado | 560 choques contra árboles reales, de 6 a 29 m/s: ninguno se atraviesa y siempre se levanta. A poca velocidad solo frena |

## Fase 4 · Imagen

| Tarea | Estado | Nota |
|---|---|---|
| Nieve pisada, nieve virgen y luz fría | Probado | Sin zonas quemadas en capturas |
| Sombras de árboles y esquiador | Probado | |
| Huellas y nieve levantada | Probado | |
| Interfaz | Probado | Horizontal y vertical |

## Fase 5 · Tacto

| Tarea | Estado | Nota |
|---|---|---|
| Inercia, pendiente, giro suave y derrape | Probado | 83 km/h normal, 104 km/h agachado |
| Frenada | Probado | De 65 km/h a parado en unos 46 m |
| Animación: reposo, remar, giro, freno, bola, salto, caída, levantarse | Falta pulido | Fluida en medidas y capturas; falta verla en vivo |
| Cámara | Falta pulido | Suavizada; falta juzgar el mareo en vivo |
| Sonido sintetizado | Hecho | **Nadie lo ha escuchado todavía** |

## Fase 6 · Rendimiento

| Tarea | Estado | Nota |
|---|---|---|
| Tres calidades y resolución adaptativa | Hecho | La adaptación no se ha visto actuar en un aparato real |
| Coste de la lógica | Probado | 0,055 ms de media por fotograma en el contenedor |
| Fotogramas por segundo en iPhone y Mac | Pendiente | Necesita los aparatos |

## Errores detectados

| Error | Estado |
|---|---|
| Los saltos no despegaban | Corregido |
| Mantener un giro hacía dar la vuelta entera | Corregido |
| El esquiador arrancaba solo en la cima | Corregido |
| Árboles lejanos azul oscuro | Corregido |
| Velocidad y "Sonido activado" ilegibles sobre la nieve | Corregido |
| La prueba de choque elegía un árbol fuera de los límites | Corregido (fallaba la prueba, no el juego) |
| Primer fotograma con un pico de 8 ms de lógica | Abierto, sin efecto visible |

## Siguiente paso recomendado

Bajar dos o tres veces en un iPhone real y apuntar tres cosas: si va fluido, si el giro táctil resulta brusco o lento, y si la cámara marea.

Después, por orden:

1. Ajustar giro, cámara y calidad con esas notas.
2. Mejorar ramas y corteza a menos de 3 m, y suavizar el fundido de los árboles.
3. Escuchar y equilibrar el sonido.
4. Dar más carácter al fuera de pista: nieve profunda visible y más rocas y cortados.
5. Solo entonces, sistemas nuevos: retos, remontes, señales.
