# Cuentas y partida en la nube

La entrada pide cuenta en la web publicada. La copia de un solo archivo (`jugar/`) sigue funcionando sin conexión y sin cuenta.

## Piezas

- **Netlify Identity** guarda correo y contraseña cifrada y envía los correos. El juego nunca almacena la contraseña.
- `src/core/account.ts`: sesión, enlaces de los correos y envío de la partida. `decide()` contiene las reglas y se prueba en `tests/account.test.ts`.
- `src/ui/front.ts`: portada, formularios, elección de partida y panel de la cuenta. `src/ui/intro.ts`: intro y carga.
- `netlify/functions/partida.mts`: leer, guardar y borrar la partida. Pregunta al servicio de cuentas de quién es la sesión en cada petición.

## Reglas al entrar

| Este navegador | Cuenta | Resultado |
|---|---|---|
| Sin partida | Con partida | Se baja |
| Partida de antes de tener cuenta | Vacía | Se pregunta: llevarla o empezar de cero |
| Partida sin relación | Con partida | Se elige una. Nunca se suman |
| Seguida aquí | Sin cambios | Se sube |
| Sin cambios | Seguida en otro sitio | Se baja |
| Seguida en los dos | Seguida en los dos | Se elige una |
| De otra persona | Cualquiera | Se aparta intacta hasta que esa persona vuelva |

Cada partida lleva un número de revisión. El servidor rechaza una subida hecha sobre una revisión antigua, así que un dispositivo no pisa a otro. Si entra una partida con menos experiencia, la sustituida se conserva aparte.

Se sube tras cada rescate, al pausar y cada dos minutos y medio. Sin conexión, quien ya tenía sesión sigue jugando y se sube al volver.

## Activarlo en Netlify (solo puede hacerlo el dueño)

1. Abrir <https://app.netlify.com/projects/alpine-mountain-rescue/identity> y pulsar **Enable Identity**.
2. En **Registration**, dejar **Open**.
3. Confirmación por correo: sin ella se juega al momento; con ella hay que abrir un enlace antes. El juego admite las dos.

## Límites conocidos

- La experiencia la calcula el navegador. Sirve para guardar el progreso propio, no para una clasificación entre jugadores.
- No hay inicio de sesión con Google: no funciona dentro del navegador de TikTok.

## Pruebas

`scripts/cuentas.mjs <alta|volver|elegir|vecino|correo|clave|caida|paneles>` usa un navegador y GoTrue, el programa de Netlify Identity, en local. Necesita GoTrue en `CUENTAS` y, para `correo` y `clave`, un buzón de prueba en `CORREO`.
