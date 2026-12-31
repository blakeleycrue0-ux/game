# Recursos y licencias

| Recurso | Origen | Licencia | Uso |
|---|---|---|---|
| Cuerpo del patrullero | MakeHuman, malla base | CC0 1.0 | Proporciones del cuerpo. Uniforme, casco, mochila, botas y esquís son propios (`tools/patroller.py`) |
| Relieve de los Alpes | Terrain Tiles (Mapzen, en AWS Open Data) | Abierta, con atribución | Montañas lejanas y forma general (`tools/alps.py`) |
| Three.js | npm | MIT | Motor de dibujo |
| Helicóptero «[Elicopter SMURD Romania](https://sketchfab.com/3d-models/elicopter-smurd-romania-d505c4eba9ef46c1b8725d1977bd0263)» | [solid3DDD](https://sketchfab.com/solid3ddd), en Sketchfab | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Helicóptero de rescate. Ver «Helicóptero» |
| Ambulancia, basada en «Mercedes-Benz Sprinter» | [Cyberbotics, Webots](https://github.com/cyberbotics/webots) | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) | Vehículo de rescate del valle (`src/assets/ambulancia.bin`) |
| Descodificador meshoptimizer | Arseny Kapoulkine, [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | Descomprime el modelo del helicóptero (`src/vendor/meshopt_decoder.js`) |

Atribución del relieve: Terrain Tiles de Mapzen. Producido con datos y financiación de la Unión Europea: Copernicus, EU-DEM.

## Helicóptero

Atribución: «Elicopter SMURD Romania», de solid3DDD, con licencia CC BY 4.0. El crédito, con sus tres enlaces, también está en el menú del juego. **No se debe quitar.**

Cambios respecto al original: escala al 95 % (el rotor pasa a 10,1 m, como el real), morro hacia −Z, vértices compactados, tres niveles de detalle añadidos para lejos, texturas en WebP y giro de rotores y apertura de puertas por programa. El nivel más cercano conserva todos los triángulos.

El GLB original no está en el repositorio: solo la versión adaptada (`src/assets/smurd.bin`), que se genera con `tools/smurd_tex.py` y `tools/smurd.mjs`. Los rótulos «SMURD», «112» y «Guvernul României» vienen en el modelo; el juego no tiene relación con ese servicio.

## Ambulancia

Atribución: modelo Mercedes-Benz Sprinter del simulador Webots, © Cyberbotics Ltd., con licencia Apache 2.0. El crédito también está en el menú del juego. **No se debe quitar.**

Cambios respecto al original: malla compactada, rotulación propia de ambulancia, puente de luces, puertas traseras móviles, interior sanitario y niveles de detalle (`tools/ambulancia.mjs`, `src/world/van.ts`).

## Contenido propio

Edificios, demás vehículos, árboles, sonido, texturas y carteles se generan con código propio. No hay logotipos comerciales fuera de los rótulos del helicóptero: la insignia médica es una cruz blanca genérica sobre fondo rojo. Las fotografías de referencia no se incluyen en el juego ni en el repositorio.
