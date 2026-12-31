# Mountain Rescue

Simulador de rescate en montaña en 3D para navegador (iPhone, Mac, Chromebook). Eres patrullero en una estación de los Alpes: te equipas en la base, contestas a la radio y resuelves rescates a pie, esquiando, en moto de nieve, con helicóptero y con ambulancia. Al terminar uno sigues donde estés, y el siguiente aviso llega por radio. También hay bajada libre.

Las situaciones médicas son una simulación simplificada, no una guía de primeros auxilios.

## Abrir y jugar

**Sin instalar nada:** abre `jugar/mountain-rescue.html` con doble clic en Chrome, Safari o Edge. Es un único archivo y funciona sin conexión.

**Volver a una versión anterior:** en `jugar/anteriores/` están las copias jugables. La estable es `mountain-rescue-v0.8.html`; `mountain-rescue-v0.9-fase1.html` es la versión en desarrollo, con voces y alarma, pendiente de tu revisión; la anterior, `mountain-rescue-v0.6.html`.

**En el iPhone:** abre el enlace privado publicado, o sirve el proyecto desde un ordenador en la misma wifi (`npm run dev`) y entra en la dirección "Network" que aparece. Safari no ejecuta bien un `.html` abierto desde Archivos.

**Desde el código** (Node 22):

```bash
npm install
```

```bash
npm run dev
```

## Controles

| Acción | Mando (DualSense) | Teclado | Táctil |
|---|---|---|---|
| Girar, andar | Stick izquierdo | WASD o flechas | Pulgar izquierdo |
| Cámara | Stick derecho | Arrastrar con el ratón | Arrastrar a la derecha |
| Recentrar cámara | R3 | V | Vuelve sola al esquiar |
| Bola; remar si vas despacio | R2 | ↑ | Bola |
| Frenar y derrapar | L2 | ↓ | Freno |
| Saltar: mantener y soltar | ✕ | Espacio | Salto |
| Levantarse tras caer | ○ | C | Botón Levantarse |
| Reiniciar la bajada libre | ○ mantenido | T | Menú de pausa |
| Usar lo que tienes cerca | △ | E | Botón con texto |
| Poner o quitar esquís, bajar de la moto | □ | F | Botón redondo |
| Moto: gas, freno | R2, L2 | ↑, ↓ | Gas, Freno |
| Correr | Stick a fondo | WASD | Palanca a fondo |
| Esprintar | R2, a pie | Mayús | Palanca a fondo |
| Agacharse | L2, a pie | X | — |
| Radio, plano | L1, Create | R, M | Iconos de arriba |
| Responder por radio | Cruceta y ✕ | 1 a 6 | Tocar la respuesta |
| Pausa | Options | P | Icono |

En los menús: cruceta para moverse, ✕ para aceptar y ○ para volver.

## Probar con el mando de PS5 en el Mac

Hace falta [Node 22 o posterior](https://nodejs.org).

```bash
git clone -b claude/mando-dualsense https://github.com/blakeleycrue0-ux/game.git
```

```bash
cd game && npm install
```

```bash
npm run dev
```

1. Abre http://localhost:5173 en Chrome o Safari.
2. Conecta el mando por USB, o por Bluetooth: con el mando apagado, mantén Create y PS hasta que la luz parpadee y elígelo en los ajustes de Bluetooth del Mac.
3. **Pulsa cualquier botón.** El navegador no muestra el mando hasta esa primera pulsación. El menú pasará a decir "DualSense conectado".
4. Pulsa ✕ en "Esquiar" y aprieta R2 para arrancar.

La línea del mando en el menú abre una pantalla con lo que se está pulsando, las zonas muertas, la velocidad de la cámara y la vibración. Si algo no responde, mira ahí primero. El mando no funciona si el juego se abre dentro de otra página que no lo permita.

Un giro suave conserva velocidad; uno fuerte derrapa y frena.

## Calidad gráfica

Se elige sola según el aparato y baja si los fotogramas van lentos. Para forzarla (en `npm run dev` o en el archivo): `?q=alta`, `?q=media` o `?q=baja`. Con `&fixed` no se adapta. `?fps` muestra fotogramas por segundo, tiempo de CPU, llamadas de dibujo, triángulos y memoria.

## Por qué Three.js y TypeScript

Three.js pesa menos que Babylon y deja escribir los shaders de nieve y bosque, que son el grueso del juego. Las físicas son propias: un motor genérico no aporta nada a un esquiador sobre un mapa de alturas. Solo el cuerpo del patrullero y el relieve lejano parten de datos externos con licencia abierta: ver [Docs/RECURSOS.md](Docs/RECURSOS.md).

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/core` | Entrada, audio, calidad, matemáticas |
| `src/game` | Reglas, misiones, camilla, helicóptero y personas |
| `src/ui` | Interfaz, plano y estilos |
| `src/world` | Trazado, terreno, bosque, base, telecabina, vehículos, cielo, sombras |
| `src/player` | Físicas de esquí, marcha y moto, patrullero, animación, cámara, huellas y nieve |
| `src/main.ts` | Carga, estados del juego y bucle |
| `src/shaders.ts` | Luz, niebla, sombras y nieve compartidas |

La forma de la montaña se cambia en `src/world/layout.ts`; el tacto, en `src/player/physics.ts`.

## Comprobar

```bash
npm test
node scripts/telecabina.mjs viaje   # cabinas y viaje a bordo (o: gente)
node scripts/jornada.mjs            # apertura, cierre, barrido, noche y día siguiente
```

```bash
npm run build
```

```bash
npm run e2e
```

```bash
npm run misiones
```

`npm run build` regenera `jugar/mountain-rescue.html`. `npm run e2e` prueba ese archivo con teclado y con un iPhone emulado (necesita Playwright). `npm run misiones` juega las siete misiones de principio a fin. `npm run shots` guarda capturas en `shots/`.

El estado del trabajo está en [Docs/TAREAS.md](Docs/TAREAS.md).
