# Recursos y licencias

| Recurso | Origen | Licencia | Uso |
|---|---|---|---|
| Cuerpo del patrullero | MakeHuman, malla base | CC0 1.0 | Proporciones del cuerpo. Uniforme, casco, mochila, botas y esquís son propios (`tools/patroller.py`) |
| Relieve de los Alpes | Terrain Tiles (Mapzen, en AWS Open Data) | Abierta, con atribución | Montañas lejanas y forma general (`tools/alps.py`) |
| Three.js | npm | MIT | Motor de dibujo |
| Helicóptero «[Elicopter SMURD Romania](https://sketchfab.com/3d-models/elicopter-smurd-romania-d505c4eba9ef46c1b8725d1977bd0263)» | [solid3DDD](https://sketchfab.com/solid3ddd), en Sketchfab | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Helicóptero de rescate. Ver «Helicóptero» |
| Levantarse tras una caída: cuatro tomas de captura de movimiento | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) | Uso libre, también comercial; no se puede revender la base de datos tal cual. Pide el crédito que figura abajo | `src/player/clips.ts`, adaptadas al esqueleto del juego con `tools/caidas.py` |
| Ambulancia, basada en «Mercedes-Benz Sprinter» | [Cyberbotics, Webots](https://github.com/cyberbotics/webots) | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) | Vehículo de rescate del valle (`src/assets/ambulancia.bin`) |
| Voces de radio (sintéticas) | [Piper](https://github.com/OHF-Voice/piper1-gpl) con cuatro voces en español de [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) | Ver «Voces» | 315 frases en `src/assets/voces/` |
| Descodificador meshoptimizer | Arseny Kapoulkine, [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | Descomprime el modelo del helicóptero (`src/vendor/meshopt_decoder.js`) |

Atribución del relieve: Terrain Tiles de Mapzen. Producido con datos y financiación de la Unión Europea: Copernicus, EU-DEM.

## Helicóptero

Atribución: «Elicopter SMURD Romania», de solid3DDD, con licencia CC BY 4.0. El crédito, con sus tres enlaces, también está en el menú del juego. **No se debe quitar.**

Cambios respecto al original: escala al 95 % (el rotor pasa a 10,1 m, como el real), morro hacia −Z, vértices compactados, tres niveles de detalle añadidos para lejos, texturas en WebP y giro de rotores y apertura de puertas por programa. El nivel más cercano conserva todos los triángulos.

El GLB original no está en el repositorio: solo la versión adaptada (`src/assets/smurd.bin`), que se genera con `tools/smurd_tex.py` y `tools/smurd.mjs`. Los rótulos «SMURD», «112» y «Guvernul României» vienen en el modelo; el juego no tiene relación con ese servicio.

## Ambulancia

Atribución: modelo Mercedes-Benz Sprinter del simulador Webots, © Cyberbotics Ltd., con licencia Apache 2.0. El crédito también está en el menú del juego. **No se debe quitar.**

Cambios respecto al original: malla compactada, rotulación propia de ambulancia, puente de luces, puertas traseras móviles, interior sanitario y niveles de detalle (`tools/ambulancia.mjs`, `src/world/van.ts`).

## Captura de movimiento

Crédito, que también está en el menú y **no se debe quitar**: «The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.»

Son cuatro maniobras reales: desde boca abajo, de lado, boca arriba y sentado. `tools/caidas.py` las pasa al esqueleto del juego. Los archivos originales no están en el repositorio.

## Voces

Generadas en local con Piper (`scripts/voces.py`). Piper no va dentro del juego, solo el audio que produce. **Son voces sintéticas, no grabaciones.**

| Voz | Datos de origen | Licencia indicada |
|---|---|---|
| `es_ES-sharvard-medium` | [Sharvard Corpus](https://datashare.ed.ac.uk/handle/10283/574), de Aubanel, García Lecumberri y Cooke | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). **Exige crédito**: está en el menú del juego y no se debe quitar |
| `es_ES-davefx-medium` | Grabaciones de davefx | CC0 |
| `es_MX-ald-medium` | Grabaciones de ald | Unlicense |
| `es_MX-claude-high` | Voz «claude» de la comunidad hispana de Piper | Apache 2.0 |

Cambios: tono y velocidad por personaje, volumen igualado y conversión a MP3. El filtro de radio lo aplica el juego.

**A tener en cuenta si el juego se comercializa:** varias voces de Piper se entrenaron partiendo de la voz inglesa «lessac», cuyos datos tienen una licencia de investigación. Para un proyecto personal no plantea problema práctico; antes de vender el juego conviene revisarlo o poner grabaciones propias.

## Contenido propio

Edificios, demás vehículos, árboles, efectos de sonido (también la sirena), texturas y carteles se generan con código propio. No hay logotipos comerciales fuera de los rótulos del helicóptero: la insignia médica es una cruz blanca genérica sobre fondo rojo. Las fotografías de referencia no se incluyen en el juego ni en el repositorio.
