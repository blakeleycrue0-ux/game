# Vertiente

Prototipo jugable de esquí en 3D para navegador (iPhone, Mac, Chromebook). Una sola montaña: cima, pista principal de 1.240 m, una variante por el bosque y fuera de pista entre los árboles.

## Abrir y jugar

**Sin instalar nada:** abre `jugar/vertiente.html` con doble clic en Chrome, Safari o Edge. Es un único archivo y funciona sin conexión.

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
| Girar | ← → o A D | Arrastrar con el pulgar izquierdo |
| Agacharse; remar si vas despacio | ↑ o W | Bola |
| Frenar | ↓ o S | Freno |
| Saltar | Espacio: mantener y soltar | Salto: mantener y soltar |
| Volver a la cima | R | Icono de reinicio |
| Pausa | P o Esc | Icono de pausa |
| Sonido | M | Botón del menú |

Un giro suave conserva velocidad; uno fuerte derrapa y frena.

## Calidad gráfica

Se elige sola según el aparato y baja si los fotogramas van lentos. Para forzarla (en `npm run dev` o en el archivo): `?q=alta`, `?q=media` o `?q=baja`. Con `&fixed` no se adapta.

## Por qué Three.js y TypeScript

Three.js pesa menos que Babylon y deja escribir los shaders de nieve y bosque, que son el grueso del juego. Las físicas son propias: un motor genérico no aporta nada a un esquiador sobre un mapa de alturas. No hay modelos ni texturas externas: todo se genera al cargar.

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/core` | Entrada, audio, calidad, matemáticas |
| `src/world` | Trazado, terreno, bosque, rocas, cielo, sombras |
| `src/player` | Físicas, esquiador, animación, cámara, huellas y nieve |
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

`npm run build` regenera `jugar/vertiente.html`. `npm run e2e` prueba ese archivo con teclado y con un iPhone emulado (necesita Playwright). `npm run shots` guarda capturas en `shots/`.

El estado del trabajo está en [Docs/TAREAS.md](Docs/TAREAS.md).
