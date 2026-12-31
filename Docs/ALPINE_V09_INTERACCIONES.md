# ALPINE v0.9 · Interacciones · Progreso

Rama `claude/alpine-v0.9-interacciones`, separada de lo que se está probando. No está fusionada ni publicada.

Estados: PENDIENTE · EN DESARROLLO · IMPLEMENTADA SIN VERIFICAR · VERIFICADA AUTOMÁTICAMENTE · VERIFICADA VISUALMENTE · APROBADA POR EL USUARIO.

| Orden | Sistema | Estado |
|---|---|---|
| 1 | Helicóptero: entrada, salida e interior | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 2 | Ambulancia: tripulación y evacuación | PENDIENTE |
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

## Dependencias con la Fase 1

- Radio, alarma, voces y gestor de incidencias: sin cambios.
- `src/core/audio.ts`: solo se añade el efecto de la puerta; la parte de radio queda igual.
- `src/game/game.ts`: cambian subir y bajar del helicóptero. El objetivo «Subes a bordo» es texto en pantalla, sin voz.
