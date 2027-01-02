# Progresión del patrullero

Todo está en `src/game/career.ts`, en lógica pura y con las cifras arriba para poder cambiarlas.

## Niveles

Pasar del nivel *n* al *n+1* cuesta `100 + 15·(n−1) + 0,7·(n−1)²` XP (`CURVE`). Llegar al nivel 10 pide 1 583 XP, al 20 unos 5 900, al 35 unos 20 600 y al 100 unos 305 000.

| Nivel | Rango |
|---|---|
| 1 | Rescatista en prácticas |
| 10 | Patrullero |
| 20 | Patrullero experimentado |
| 35 | Rescatista sénior |
| 50 | Especialista de montaña |
| 65 | Supervisor de patrulla |
| 80 | Jefe de operaciones |
| 95 | Subcomandante |
| 100 | Comandante alpino |

El rango se ve en el perfil y en los galones del pecho: de uno a cuatro blancos y, desde Supervisor, dorados.

## De dónde sale la XP

Rescate 120, 160, 220 o 300 según la prioridad (+25 % de noche, +20 % con tormenta), rescate sin fallos 40, curas 30, accidente comunicado 20, señalizar 25, pista revisada 40, avería de luz 40, patrulla 10, último barrido 120 y coordinar a otro equipo 25. Cada punto de XP da medio crédito.

Contra las trampas: cada hecho tiene una clave que se paga una sola vez, también después de cargar una partida. Repetir el mismo aviso el mismo día da el 100, 50, 25 y 10 %.

## Sueldo

Al terminar la jornada se cobran 60 créditos más 20 por rango, y primas por rescate (30), rescate sin fallos (30), revisión (12), ayuda (10) y barrido (25). Un día sin trabajo no paga.

## Material

Cada cosa se cambia en su sitio: esquís y mochila en el almacén de la sala de reunión, ropa en las taquillas del vestuario y motos junto al banco del taller. Los esquís y las motos cambian de verdad la conducción (`Feel`), con diferencias pequeñas y sin más velocidad punta. La moto nueva aparece en su plaza del garaje. Todo rescate se puede hacer con el equipo de serie.

## Qué comprueba el servidor

`netlify/lib/ritmo.ts` mira cada partida que se sube. El servidor no ve los rescates, así que **no puede demostrar que cada uno ocurrió**. Lo que hace es apuntar una XP «de confianza» que no crece más deprisa de lo que permite el tiempo pasado, y marcar las partidas cuyos créditos no salen de la XP y los sueldos. La partida del jugador no se modifica. Mientras no haya clasificaciones ni intercambio entre jugadores, hacer trampas solo afecta a quien las hace.

## Partidas anteriores

Conservan XP, créditos y equipo. Quien ya era Patrullero o más con los rangos antiguos empieza como mínimo en el nivel 10.

Pruebas: `npx vitest run` y `node scripts/progreso.mjs`.
