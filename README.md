# Mountain Rescue

Simulador de rescate en montaña en 3D para navegador (iPhone, Mac, Chromebook). Eres patrullero en una estación de los Alpes: te equipas en la base, contestas a la radio y resuelves seis rescates a pie, esquiando, en moto de nieve y con helicóptero. También hay bajada libre.

Las situaciones médicas son una simulación simplificada, no una guía de primeros auxilios.

## Abrir y jugar

**Sin instalar nada:** abre `jugar/mountain-rescue.html` con doble clic en Chrome, Safari o Edge. Es un único archivo y funciona sin conexión.

**En el iPhone:** abre el enlace privado publicado, o sirve el proyecto desde un ordenador en la misma wifi (`npm run dev`) y entra en la dirección "Network" que aparece. Safari no ejecuta bien un `.html` abierto desde Archivos.

**Desde el código** (Node 22):

```bash
npm install
```

```bash
npm run dev
```

## Controles

| Acción | Teclado | Táctil |
|---|---|---|
| Andar, girar | WASD o flechas | Pulgar izquierdo |
| Correr | Mayús | Palanca a fondo |
| Mirar | Arrastrar con el ratón | Arrastrar a la derecha |
| Usar, coger, atender (a veces hay que mantener) | E | Botón con texto |
| Poner o quitar esquís, bajar de la moto | F | Botón redondo |
| Esquí: remar o agacharse, frenar, saltar | ↑, ↓, Espacio | Bola, Freno, Salto |
| Moto: gas, freno | ↑, ↓ | Gas, Freno |
| Radio, plano | R, M | Iconos de arriba |
| Pausa, sonido | P, N | Icono, botón del menú |
| Repetir bajada libre | T | Desde el final |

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

`npm run build` regenera `jugar/mountain-rescue.html`. `npm run e2e` prueba ese archivo con teclado y con un iPhone emulado (necesita Playwright). `npm run misiones` juega las seis misiones de principio a fin. `npm run shots` guarda capturas en `shots/`.

El estado del trabajo está en [Docs/TAREAS.md](Docs/TAREAS.md).
