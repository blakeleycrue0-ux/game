# ALPINE v0.9 · Mundo abierto · Progreso

Rama `claude/alpine-v0.9-mundo`. Publicado en el proyecto Netlify `alpine-mountain-rescue`. `vertiente-ski.netlify.app` no se toca. Ninguna Pull Request fusionada.

Estados: PENDIENTE · EN DESARROLLO · IMPLEMENTADA SIN VERIFICAR · VERIFICADA AUTOMÁTICAMENTE · VERIFICADA VISUALMENTE · APROBADA POR EL USUARIO.

| Orden | Sistema | Estado |
|---|---|---|
| 1 | Guardado automático y continuar partida | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 2 | Choques con visitantes y accidentes | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 3 | Más visitantes con comportamientos naturales | PENDIENTE |
| 4 | Redes naranjas y colchonetas | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 5 | Focos e iluminación nocturna | PENDIENTE |
| 6 | Más pistas verdes, azules, rojas y negras | PENDIENTE |
| 7 | Estación de telecabinas (referencias de Sierra Nevada recibidas) | PENDIENTE |
| 8 | Señalización y mantenimiento | PENDIENTE |
| 9 | Optimización y pruebas completas | PENDIENTE |

Después: realismo visual avanzado, en `Docs/ALPINE_V09_VISUAL.md`.

## 1 · Guardado

Se guarda en IndexedDB, con tres copias que rotan para el turno y otras tres para la bajada libre, y una copia inmediata al cerrar la página. Cada partida lleva versión y suma de comprobación: si la última está dañada se usa la anterior.

- **Cuándo:** cada 30 s, al cambiar de modo o vehículo, al entrar o salir de un edificio, al terminar un rescate, al pausar, al pasar a segundo plano y con el botón «Guardar partida».
- **Qué:** jugador, cámara, modo, moto, camilla, equipo, hora y día, tiempo, misiones, pacientes, avisos, equipos, ambulancia, helicóptero, telecabina, visitantes y ajustes.
- **Al volver:** las misiones se retoman en su paso. Si el punto guardado queda dentro de un obstáculo, se aparta hasta un sitio libre.
- **Exportar e importar:** el archivo solo contiene datos y se rechaza si está alterado, es de otra cosa o de una versión posterior.

**Límites:** el navegador o el usuario pueden borrar los datos locales. No hay sincronización entre Mac e iPhone. Una cabina se retoma en su punto del recorrido. Las pistas abiertas y cerradas se guardarán cuando existan (fase 6).

**Dependencia con la fase 1 de la v0.9:** hubo que añadir lectura y restauración al gestor de avisos (`ops.ts`) y a los equipos (`teams.ts`). Su comportamiento al jugar no cambia.

**Comprobado:** `node scripts/guardado.mjs` cierra el navegador de verdad y lo vuelve a abrir en 12 casos. `node scripts/misiones.mjs <misión> --guardar` completa cada misión guardando y restaurando cada pocos segundos.

Vídeos: `Docs/Capturas/v0.9/Mundo/01_guardado`.

## 2 · Choques

Cada contacto se resuelve con la velocidad relativa, el ángulo y las masas (`src/game/crowd.ts`). De ahí sale el resultado: roce, desequilibrio, caída o accidente. De lado se aguanta menos que de frente.

- Chocan el jugador a pie, esquiando o en moto, los visitantes entre sí, los equipos y sus motos. Nadie se atraviesa.
- El personaje pierde el equilibrio, lucha por mantenerlo y se recupera o cae. Quien cae a pie se queda un momento, hinca la rodilla y se levanta.
- Los visitantes ven venir a los demás y los esquivan. A veces uno se despista, y de ahí salen los choques entre ellos.
- Los que están cerca se paran y miran. Uno puede quitarse los esquís y hacer señas.
- Un golpe muy fuerte deja un herido: es la misma persona, no una copia. Aparece «Avisar a Central» y su rescate es una misión completa.
- En bajada libre no se abren avisos.

**Comprobado:** `npx vitest run` y `node scripts/choques.mjs <caso>`.

Vídeos: `Docs/Capturas/v0.9/Mundo/02_choques`.

**Falta:** las caídas siguen hechas por código, no con captura de movimiento.

## 4 · Redes y colchonetas

**Redes:** 472 m en seis tramos: cuatro curvas de la azul, una de la variante y la cuña donde ambas se separan. Llevan malla, tres cuerdas, postes flexibles cada 2,5 m, ganchos y tensores clavados en los extremos, y siguen la pendiente.

**Colchonetas:** tres de las once pilonas, las que están a menos de 15 m de la pista. Ocho cojines de espuma con funda, costuras, ojales, correas y hebillas.

| Contra qué | Qué pasa |
|---|---|
| Red | Cede hasta 1,35 m, los postes flexan, frena y devuelve un poco. Desequilibra desde 6 km/h y tira desde 20 km/h |
| Colchoneta | Absorbe el golpe. Desequilibra desde 7 km/h y tira desde 25 km/h |
| Árbol o poste | Tira desde 15 km/h |
| Roca | Tira desde 12 km/h |

A pie y en moto la red cede un palmo y para. Los visitantes cercanos usan la misma física que el jugador.

**Comprobado:** `node scripts/redes.mjs`: 84 choques contra la red, hasta 72 km/h, sin atravesarla. Coste: de 394 a 405 llamadas de dibujo en pista.

Capturas y vídeos: `Docs/Capturas/v0.9/Mundo/03_redes`.

**Falta:** redes en los remontes y en zonas cerradas, que irán con la nueva estación (7) y la señalización (8). Las balizas de pista todavía no reaccionan al golpe.
