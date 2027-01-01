# ALPINE v0.9 · Interacciones · Progreso

Helicóptero en la rama `claude/alpine-v0.9-interacciones`; ambulancia en `claude/alpine-v0.9-ambulancia`, que parte de ella. Separadas de lo que se está probando: ni fusionadas ni publicadas.

Estados: PENDIENTE · EN DESARROLLO · IMPLEMENTADA SIN VERIFICAR · VERIFICADA AUTOMÁTICAMENTE · VERIFICADA VISUALMENTE · APROBADA POR EL USUARIO.

| Orden | Sistema | Estado |
|---|---|---|
| 1 | Helicóptero: entrada, salida e interior | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 2 | Ambulancia: tripulación y evacuación | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 3 | Telecabinas: embarque, puertas y pasajeros | PENDIENTE |
| 4 | Equipos de rescate: desplazamiento e interacción | PENDIENTE |
| 5 | Telesillas: operadores y funcionamiento | PENDIENTE |
| 6 | Animaciones humanas y objetos médicos | PENDIENTE |
| 7 | Detalles de instalaciones y entorno | PENDIENTE |

## 1 · Helicóptero

**Antes:** al pulsar «Subir», el personaje desaparecía y la cámara saltaba al exterior del aparato. Al bajar, aparecía ya de pie en la nieve.

**Ahora, por cualquiera de los dos costados:**

1. Camina hasta la puerta y se encara.
2. Deja los esquís en el portaesquís del patín.
3. Agarra la corredera y la abre; antes se abría sola.
4. Se agacha, pisa el patín, se sujeta al marco y entra.
5. Se gira, se sienta y cierra la puerta.
6. La cámara pasa sin cortes al asiento. Con F, cuadrado o el botón de pantalla se cambia entre vista interior y exterior.
7. Solo entonces se puede despegar.

Al bajar abre, se levanta agachado, pisa el patín, apoya un pie y luego el otro, recoge los esquís, se gira y recupera el control. Solo se ofrece con el aparato posado.

Piloto y copiloto van sentados a los mandos. Los asientos y el interior ya venían en el modelo SMURD y sus puertas ya eran piezas separadas: no ha hecho falta Blender ni tocar el modelo.

**Cómo está hecho:** `src/player/climb.ts` (cadera, torso, pies y manos en ejes del vehículo, resueltos con el esqueleto) y `src/game/boarding.ts` (fases, puerta, esquís, cámara y tripulación). Servirá también para motos, ambulancia y cabinas. No son clips capturados de una persona real.

**Comprobado:** `node scripts/embarque.mjs dcha` e `izq` miden cada fotograma: el cuerpo nunca desaparece ni salta, los pies no se hunden, la cámara no corta y no se despega con la puerta abierta. La misión de vuelo se completa entera.

**Pendiente**

- Los dos sanitarios de la camilla siguen saliendo y entrando de la cabina sin sentarse ni bajar por el patín.
- El paciente no se ve dentro durante el vuelo.
- El cinturón no se abrocha.
- Los esquís pasan de la espalda al portaesquís guiados por las manos, sin una animación de soltar las correas.

**No se ha podido probar:** iPhone, Safari y DualSense reales, fotogramas por segundo reales y el sonido al oído. El roce y el golpe de la puerta son síntesis, como el resto de efectos.

## 2 · Ambulancia

**Antes:** los sanitarios aparecían de pie dentro al parar, las puertas se abrían solas y la camilla salía y entraba como por una rampa, con sus patas atravesando el estribo. El interior era casi solo un armario.

**Ahora**

1. Los dos sanitarios y el conductor viajan sentados desde que la ambulancia sale a la carretera.
2. Al parar, el de atrás se levanta, abre las dos hojas con las manos y baja por el estribo.
3. El de dentro suelta el anclaje y empuja la camilla por la guía. Fuera la recogen, y las patas se despliegan al pasar el estribo.
4. Van al trineo, pasan al paciente y vuelven, como antes, pero sin saltos en la curva ni en el cambio de sentido.
5. Elevan la camilla a la altura de la caja. Uno empuja y el otro la guía; las patas se pliegan al llegar.
6. El primero sube, tira de ella hasta el tope, la ancla y se sienta. El segundo sube, cierra una hoja, luego la otra, y se sienta.
7. Solo entonces arranca, con el paciente y los dos sanitarios dentro.

**Interior:** guía con topes y palanca de anclaje, dos asientos abatibles con respaldo y cinturón, vitrinas con material, monitor con su traza, oxígeno, gotero, aspirador, extintor, asideros y estribo antideslizante.

**Sonido (síntesis, sin archivos):** pestillo, portazo, pasos en la caja, ruedas y anclaje. Sirena bitonal solo en carretera: se calla al acercarse y baja de volumen mientras habla la radio.

**Cómo está hecho:** `src/game/loading.ts` (maniobra y posturas), `src/player/climb.ts` (el mismo sistema del helicóptero), `src/game/handover.ts` (camilla y recorrido), `src/world/van.ts` (interior). La carrocería es la misma. No son clips capturados de una persona real.

**Comprobado:** `node scripts/relevo.mjs [x z rumbo]` mide cada fotograma con el trineo en cuatro sitios distintos: nadie salta ni desaparece, la camilla no da tirones, botas y ruedas no se hunden, el casco no atraviesa las puertas y en marcha los tres siguen en su sitio. Las misiones se completan enteras.

**Ten en cuenta:** la maniobra dura más que antes: unos 22 s la descarga y 28 s la carga.

**Pendiente**

- El conductor no baja del vehículo: la puerta de la cabina no es una pieza separada en el modelo.
- Los cinturones de los sanitarios se ven en el respaldo, pero no se abrochan.
- Durante el viaje los sanitarios miran al paciente, pero aún no lo atienden con material (va en el punto 6).
- Al pasar al paciente del trineo a la camilla, la manta naranja desaparece al levantarlo y reaparece al tumbarlo (va en el punto 6).
- Si el trineo queda pegado a las puertas traseras (a menos de unos 5 m), la camilla puede atravesarlo al salir.
- El equipo del helicóptero sigue con la maniobra anterior.

**No se ha podido probar:** iPhone, Safari y DualSense reales, fotogramas por segundo reales y los sonidos al oído.

## Dependencias con la Fase 1

- Radio, alarma, voces y gestor de incidencias: sin cambios.
- `src/core/audio.ts`: solo se añaden los efectos de puertas, camilla y sirena de la ambulancia; la parte de radio queda igual.
- `src/game/game.ts`: cambian subir y bajar del helicóptero. El objetivo «Subes a bordo» es texto en pantalla, sin voz.
