# ALPINE v0.9 · Mountain Rescue Operations · Progreso

Rama: `claude/alpine-v0.9`. Parte de la v0.8, que sigue intacta en `jugar/anteriores/mountain-rescue-v0.8.html` y en producción.

**Estados:** PENDIENTE · EN DESARROLLO · IMPLEMENTADA SIN VERIFICAR · VERIFICADA AUTOMÁTICAMENTE · VERIFICADA VISUALMENTE · APROBADA POR EL USUARIO

Una prueba automática no es una aprobación. **Nada está aprobado por el usuario todavía.** Todo se ha comprobado en un contenedor sin tarjeta gráfica ni altavoces: no hay medida de fotogramas por segundo, ni prueba en iPhone, ni nadie ha escuchado las voces.

## Fase 1 · Radio, alarmas y central de emergencias

| Función | Estado | Cómo se ha comprobado |
|---|---|---|
| Voces audibles para Central, remontes, patrulla, piloto, sanitarios y apoyo | VERIFICADA AUTOMÁTICAMENTE | 315 frases con archivo propio. `central.mjs voces` mide la salida del juego: con voz, más de 13 dB por encima del mismo mensaje sin ella. Falta que alguien las escuche |
| Que se entiendan | VERIFICADA AUTOMÁTICAMENTE | Transcritas con Whisper; las que fallaban se repitieron o se cambió la frase |
| Mandos: DualSense simulado, teclado y táctil siguen funcionando | VERIFICADA AUTOMÁTICAMENTE | `e2e.mjs`: 71 comprobaciones. El DualSense y el iPhone reales, sin probar |
| Filtro de radio, apertura de canal, ruido, limitador y volumen | VERIFICADA AUTOMÁTICAMENTE | Pico máximo por debajo de la saturación en los cinco canales |
| Subtítulos, volumen y desactivar voces | VERIFICADA VISUALMENTE | `central.mjs ajustes` y captura |
| Prioridad de mensajes: nunca dos a la vez, lo crítico interrumpe | VERIFICADA AUTOMÁTICAMENTE | 6 pruebas unitarias y 0 solapes en 40 minutos simulados con cada ritmo |
| Alarma general: sirena, girofaros y aviso en pantalla | VERIFICADA VISUALMENTE | `central.mjs alarma`, capturas y vídeo |
| La alarma solo suena con prioridad máxima y termina | VERIFICADA AUTOMÁTICAMENTE | `central.mjs alarma` |
| Los compañeros dejan lo que hacen, salen y preparan las motos | VERIFICADA VISUALMENTE | Capturas y vídeo |
| Incidencias con número, estado, prioridad, equipo, pacientes, vehículos y evolución | VERIFICADA AUTOMÁTICAMENTE | Pruebas unitarias y `central.mjs doble` |
| Varias a la vez, sin perder personas ni sustituir misiones | VERIFICADA AUTOMÁTICAMENTE | `central.mjs doble` y `equipos` |
| Aceptar, asignar, consultar y cambiar de misión | VERIFICADA VISUALMENTE | `central.mjs doble`, capturas y vídeo |
| Bravo y Charlie resuelven avisos enteros sin teletransportarse | VERIFICADA VISUALMENTE | `central.mjs equipos`: 0 saltos de posición |
| Frecuencia tranquila, normal o intensa, con intervalo configurable | VERIFICADA AUTOMÁTICAMENTE | `central.mjs ritmo`, tabla de abajo |
| Misiones que continúan sin volver a la cima | VERIFICADA AUTOMÁTICAMENTE | `central.mjs seguido`: tres avisos seguidos |

### Ritmo medido: 40 minutos simulados con cada ajuste

| Ajuste | Avisos | Separación media | La más corta | Máximo abiertos a la vez |
|---|---|---|---|---|
| Tranquila | 7 | 369 s | 328 s | 1 |
| Normal | 11 | 224 s | 164 s | 2 |
| Intensa | 16 | 147 s | 77 s | 3 |

La separación real es mayor que el intervalo elegido porque se alarga con cada aviso abierto y con los equipos ocupados.

### Pruebas pedidas

| Prueba | Resultado | Para repetirla |
|---|---|---|
| Voz de radio audible | 20 de 20 | `node scripts/central.mjs voces` |
| Alarma y reacción de los compañeros | 16 de 16 | `node scripts/central.mjs alarma` |
| Dos emergencias simultáneas | 15 de 15 | `node scripts/central.mjs doble` |
| Asignación a equipos | 8 de 8 | `node scripts/central.mjs equipos` |
| Tranquila, normal e intensa | 8 de 8 en cada una | `node scripts/central.mjs ritmo intensa` |
| Seguir sin volver a la cima | 13 de 13 | `node scripts/central.mjs seguido` |
| Las ocho misiones de la v0.8 | Las ocho se completan; ver «Tormenta» abajo | `node scripts/misiones.mjs esquiador` |

Evidencias en `Docs/Capturas/v0.9/Fase01/`.

### Rendimiento, calidad baja

| Escena | v0.8 | v0.9 |
|---|---|---|
| Base | 125 dibujados, 552 mil triángulos | 129 y 584 mil |
| Pista | 391 y 1.239 mil | 391 y 1.239 mil |
| Bosque | 424 y 1.362 mil | 424 y 1.362 mil |
| Archivo del juego | 6,7 MB | 10,0 MB |

El archivo crece por las voces. **Los 30 o 60 fotogramas por segundo no están medidos**: hace falta un dispositivo real.

### Errores encontrados y corregidos en esta fase

- Un enlace de los créditos del menú, ya oculto, se quedaba con el toque de la palanca y no se podía andar en móvil. La causa ya existía en la v0.8, aunque allí los enlaces caen en otro punto de la pantalla.
- «Pista» sonaba como «Vista»: el recorte se comía la consonante. Voces regeneradas.
- La sirena y la radio juntas saturaban. Salida limitada: pico máximo 0,87 sobre 1.
- El acompañante del herido se quedaba dentro de la camilla. Ahora se aparta.

### Problemas pendientes de la fase 1

- Falta escuchar las voces: son sintéticas y pueden sonar planas. Con cinco voces para 19 personajes, algunos se parecen.
- El sonido no se ha probado en Safari ni en un iPhone.
- Las etiquetas del plano se pisan cuando hay varias incidencias juntas.
- «Tormenta»: el robot de prueba se atasca en el bosque alguna vez, 1 de 19 en la v0.9 y 1 de 18 en la v0.8. No es de esta fase y falta saber si le pasaría a una persona.
- El equipo médico no se ve colocado sobre el paciente, y las animaciones siguen siendo por código.

### Volver atrás

- Fase 1: `jugar/anteriores/mountain-rescue-v0.9-fase1.html`.
- v0.8 estable: `jugar/anteriores/mountain-rescue-v0.8.html`, sin tocar. Es la que sigue en producción.

## Fase 2 · Física y accidentes

| Función | Estado |
|---|---|
| Gravedad, inercia, pendientes, saltos y aterrizajes por superficie | PENDIENTE |
| Colisiones de NPC con personas y objetos | PENDIENTE |
| Obstáculos en pista | PENDIENTE |
| Accidentes espontáneos con reacción y aviso | PENDIENTE |

## Fase 3 · Personas y equipos

| Función | Estado |
|---|---|
| Más población en la estación, con actividades | PENDIENTE |
| Conversaciones ambientales | PENDIENTE |
| Equipos con funciones: jefe, rescatista, sanitario, conductor, piloto, operador | PENDIENTE |
| Varios equipos en una misma misión, cada uno con su tarea | PENDIENTE |
| Patrullas autónomas | PENDIENTE |

Bravo y Charlie son una base para esto, pero los dos miembros hacen lo mismo y no patrullan.

## Fase 4 · Centro médico y vehículos

| Función | Estado |
|---|---|
| Sanitarios con voz y rutinas completas | PENDIENTE |
| Centro médico funcional en el valle | PENDIENTE |
| Física de vehículos: peso, derrape, suspensión, atascos y daños visuales | PENDIENTE |

## Fase 5 · Telesillas y clima

| Función | Estado |
|---|---|
| Telesillas con operadores | PENDIENTE |
| Clima cambiante y gradual | PENDIENTE |

## Fase 6 · Jornada y eventos

| Función | Estado |
|---|---|
| Jornada con reunión, sector, inspecciones, descansos y cierre | PENDIENTE |
| Eventos especiales sobre la arquitectura de incidencias | PENDIENTE |
