# Evidencias

Todo sale de la versión compilada que se juega (`jugar/mountain-rescue.html`), con el motor real. No hay imágenes conceptuales ni retoque.

- `antes_…`: versión 0.6, `jugar/anteriores/mountain-rescue-v0.6.html`.
- `despues_…` o sin prefijo: versión actual. Sin prefijo significa que antes no existía.
- Las escenas se preparan con un guion (`scripts/evidencia.mjs`): se coloca al personaje, se fija la cámara y se deja correr el juego. Los vídeos se graban fotograma a fotograma, así que **no miden la fluidez**.
- Para repetirlas: `scripts/tanda.sh <carpeta> <prefijo> <escenas>`.

| Carpeta | Qué ha cambiado | Prueba | Coste |
|---|---|---|---|
| `01_Helicoptero` | Nube de nieve que nace con la altura y la potencia del rotor, balizas y focos visibles. `heli.mp4`: aproximación, estacionario y toma | `scripts/vuelo.mjs ciclo`: sin saltos ni errores | Posándose, igual que antes |
| `02_Nieve` | Huella doble que se ensancha y se aclara al derrapar, se corta en el aire y se borra poco a poco | Vista en `huellas` y `salto` | Sin coste apreciable |
| `03_Personaje` | Giros, derrape, salto y caída; esprintar, agacharse y colocarse los esquís. `esquia.mp4`, `anda.mp4`. `frenada`: la nube ya no tapa al esquiador | `scripts/e2e.mjs`, 6 bloques | Un par de esquís más |
| `04_Estacion` | Taquilla, esquieros, bancos, plano y farolas; cabinas con cojines, respaldos, calefactor y luz | `scripts/telecabina.mjs`: 13/13 y 4/4 | Detalle de cabina solo a menos de 48 m |
| `05_NPC` | Snowboarders, material al hombro y puesta de esquís. `lejos`: el mismo esquiador se aleja sin desaparecer. `tabla.mp4` | `scripts/abierto.mjs gente`: 4/4 | Mismo número de personas |
| `06_Ambulancia` | Ambulancia, interior y entrega completa. También puesto médico y camilla al helicóptero. `entrega.mp4` | `scripts/misiones.mjs ambulancia` | Con detalle reducido de lejos |
| `07_Iluminacion` | Más luz de rebote y nieve en los árboles, copas de alturas distintas y corros de árboles jóvenes. **El interior de la base y la luz general no han cambiado** | 17/17 pruebas de física y bosque | Unos 80.000 triángulos más en pista |
| `08_MundoAbierto` | Radio con respuestas, aviso nuevo donde estés al acabar, horas del día y ritmo configurable | `scripts/abierto.mjs avisos`: 14/14; `scripts/jornada.mjs`: 14/14 | Ninguno |
| `09_Rendimiento` | Triángulos y llamadas de dibujo por calidad | `scripts/medidas.mjs carga` | |

En `07_Iluminacion` los árboles no están en el mismo sitio en las dos versiones: el bosque se ha vuelto a repartir. La cámara sí es la misma.

Todo está tomado con la versión final, salvo un ajuste posterior de la nube de nieve al frenar: `esquia`, `frenada` y `esquia.mp4` sí lo incluyen.
