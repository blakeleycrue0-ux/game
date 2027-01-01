# ALPINE v0.9 · Mundo abierto · Progreso

Rama `claude/alpine-v0.9-mundo`. Publicado en el proyecto Netlify `alpine-mountain-rescue`. `vertiente-ski.netlify.app` no se toca. Ninguna Pull Request fusionada.

Estados: PENDIENTE · EN DESARROLLO · IMPLEMENTADA SIN VERIFICAR · VERIFICADA AUTOMÁTICAMENTE · VERIFICADA VISUALMENTE · APROBADA POR EL USUARIO.

| Orden | Sistema | Estado |
|---|---|---|
| 1 | Guardado automático y continuar partida | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 2 | Choques con visitantes y accidentes | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 3 | Más visitantes con comportamientos naturales | VERIFICADA AUTOMÁTICAMENTE y en vídeo (falta tu aprobación) |
| 3b | Caídas, esquís que se sueltan, levantarse y ayuda | VERIFICADA AUTOMÁTICAMENTE y en vídeo (falta tu aprobación) |
| 4 | Redes naranjas y colchonetas | VERIFICADA VISUALMENTE (falta tu aprobación) |
| 5 | Focos e iluminación nocturna | VERIFICADA AUTOMÁTICAMENTE y en capturas (falta tu aprobación) |
| 6 | Snowpark y más pistas verdes, azules, rojas y negras | VERIFICADA AUTOMÁTICAMENTE y en vídeo (falta tu aprobación) |
| 6b | Abrir y cerrar pistas | VERIFICADA AUTOMÁTICAMENTE y en capturas (falta tu aprobación) |
| 7 | Estación del valle, grande y transitable | VERIFICADA AUTOMÁTICAMENTE y en vídeo (falta tu aprobación) |
| 7b | Telesilla Mirador | VERIFICADA AUTOMÁTICAMENTE y en vídeo (falta tu aprobación) |
| 8 | Señalización y mantenimiento | EN DESARROLLO: hechos cierres, paneles, cuadros de luz y cañones; faltan más averías y trabajos de mantenimiento |
| 9 | Optimización y pruebas completas | EN DESARROLLO: regresión automática en cada versión; faltan medidas en tu Mac, Chromebook e iPhone |

Después: realismo visual avanzado, en `Docs/ALPINE_V09_VISUAL.md`.

## 1 · Guardado

Se guarda en IndexedDB, con tres copias que rotan para el turno y otras tres para la bajada libre, y una copia inmediata al cerrar la página. Cada partida lleva versión y suma de comprobación: si la última está dañada se usa la anterior.

- **Cuándo:** cada 30 s, al cambiar de modo o vehículo, al entrar o salir de un edificio, al terminar un rescate, al pausar, al pasar a segundo plano y con el botón «Guardar partida».
- **Qué:** jugador, cámara, modo, moto, camilla, equipo, hora y día, tiempo, misiones, pacientes, avisos, equipos, ambulancia, helicóptero, telecabina, visitantes y ajustes.
- **Al volver:** las misiones se retoman en su paso. Si el punto guardado queda dentro de un obstáculo, se aparta hasta un sitio libre.
- **Exportar e importar:** el archivo solo contiene datos y se rechaza si está alterado, es de otra cosa o de una versión posterior.

**Límites:** el navegador o el usuario pueden borrar los datos locales. No hay sincronización entre Mac e iPhone. Una cabina se retoma en su punto del recorrido. Las pistas abiertas y cerradas también se guardan.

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

Las caídas y la forma de levantarse se rehicieron después: apartado 3b.

## 3 · Visitantes

Principiantes, intermedios, expertos, surfistas, familias, clase con monitor, operarios de telecabina, mantenimiento, rescatistas y paseantes. Cada nivel baja con su velocidad, sus giros y sus pausas. Van en grupos, se esperan, hacen cola, suben en cabina, se sientan en la terraza, hablan de pie y se van a casa al cierre.

Los lejanos se simulan con una versión sencilla. Aparecen y desaparecen solo fuera de la vista: `node scripts/gente.mjs saltos`.

**Comprobado:** `node scripts/gente.mjs censo`, `saltos` y `coste`. Vídeos: `Docs/Capturas/v0.9/Mundo/04_visitantes`.

**Falta:** personal de restaurante, que va con el restaurante.

## 3b · Caídas

| Qué | Cómo |
|---|---|
| Fijaciones | Se sueltan según la fuerza del golpe y algo de azar. Una caída leve no suelta nada; una fuerte suelta uno, los dos o también los bastones |
| Material suelto | Sale con la inercia del golpe, resbala según la pendiente, choca y se queda en la nieve. No desaparece |
| En el suelo | Te quedas tumbado, con pequeños movimientos, hasta que pides levantarte. Nadie se levanta solo de golpe |
| Levantarse | Cuatro maniobras con captura de movimiento real: boca abajo, de lado, boca arriba y sentado. Con los esquís puestos la maniobra es otra, hecha a mano |
| Recuperar | Vas a pie a por cada pieza, la recoges y te pones los esquís |
| Ayuda | Otro esquiador para al lado, baja a pie, se agacha, tiende la mano y tira de ti. La mano se queda a menos de 2,5 cm de la tuya |
| Visitantes | Las mismas reglas. Unos siguen, otros van a por el esquí y solo los que se hacen daño piden ayuda |
| Guardado | Se guardan la postura, qué has perdido y dónde está cada pieza. Las partidas antiguas siguen abriendo |

**Comprobado:** `node scripts/caidas.mjs jugador`, `visitantes`, `ayuda` y `guardar`. Vídeos: `Docs/Capturas/v0.9/Mundo/05_caidas`.

**Cambio en pruebas anteriores:** varias suponían que te levantabas solo. Ahora piden levantarse y recogen los esquís, como haría el jugador.

**Fallo corregido de paso:** si Central no podía abrir más avisos, un visitante golpeado se quedaba tumbado para siempre.

**Camilla a pie:** si te pasas del paciente con la camilla, con esquís no se puede subir de vuelta. Ahora la giras y la arrastras a pie. Antes la misión se podía quedar atascada. Prueba: `node scripts/parque.mjs arrastre`.

**Falta:** el vuelo de la caída, antes de tocar el suelo, sigue siendo física y código.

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

**Falta:** redes en los remontes. Las balizas de pista todavía no reaccionan al golpe.

## 6 · Pistas y snowpark

| Nº | Pista | Nivel | Longitud | Desnivel | Pendiente media / máxima |
|---|---|---|---|---|---|
| 1 | La Vaguada | azul | 1304 m | 347 m | 27 % / 41 % |
| 2 | La Variante | roja | 569 m | 162 m | 29 % / 46 % |
| 3 | Los Enebros | verde | 778 m | 126 m | 16 % / 24 % |
| 4 | La Canal | negra | 977 m | 254 m | 26 % / 73 % |
| 5 | El Mirador | verde | 897 m | 207 m | 23 % / 32 % |
| 6 | La Solana | azul | 728 m | 196 m | 27 % / 48 % |
| 7 | El Barranco | roja | 810 m | 219 m | 27 % / 45 % |
| 8 | Snowpark | snowpark | 476 m | 135 m | 28 % / 42 % |
| 9 | El Tubo | negra | 498 m | 136 m | 27 % / 45 % |

Cada pista sale de otra y llega a otra. Tienen rótulo de entrada con número, nombre y dificultad, flechas en los desvíos, discos en los bordes y redes en las curvas exteriores cerradas. El plano de la estación las dibuja todas.

**Snowpark:** tres líneas (pequeña, media y grande) con nueve saltos y doce piezas: cajones, barandillas y tubos, rectos, quebrados, curvos y en arcoíris.

| Qué | Cómo |
|---|---|
| Saltos | Son nieve con forma. El vuelo sale de la velocidad y de la rampa, sin trayectoria preparada: de 2 a 16 m |
| Barandillas | Te subes si llegas a su altura y alineado. Hay que mantener el equilibrio; si lo pierdes, te caes. También se puede saltar desde ellas |
| Choque | De lado o de frente no se atraviesan |
| Visitantes | Eligen línea según su nivel, esperan turno arriba, saltan, usan las piezas y a veces se caen |
| Guardado | Cada visitante recupera su pista. Si guardas encima de una barandilla, vuelves de pie en el mismo punto |

**Comprobado:** `node scripts/parque.mjs piezas`, `saltos`, `gente`, `turno`, `pistas` y `guardar`. Un esquiador prudente baja las siete combinaciones de pista sin caerse. Coste: mismas llamadas de dibujo que antes y algo menos de triángulos. Vídeos: `Docs/Capturas/v0.9/Mundo/06_pistas`.

**Fallos corregidos de paso:** grupos que se quedaban parados para siempre esperando a un compañero descolocado; un visitante que iba a ayudar y acababa subiendo la ladera a pie cientos de metros; esquiadores empujando sin fin contra un árbol; personal atravesando las mesas de la terraza; visitantes que, tras caer fuera de la pista, bajaban un rato entre los árboles (ahora frenan, se quitan los esquís, vuelven andando a la pista y se los calzan); y gente que se calzaba los esquís entre las mesas. Pruebas nuevas: `node scripts/atascos.mjs` (unos 1.400 minutos simulados sin bloqueos de más de 100 s; con máquina lenta la prueba simula menos tiempo) y `node scripts/gente.mjs mesas`.

**Cambio en una prueba anterior:** la de choques con árboles exigía caída a partir de 36 km/h. Con el terreno nuevo un caso llega al árbol de refilón, con 3,9 m/s de golpe, y solo frena, que es lo previsto por debajo de 4,2 m/s. La prueba ahora mira la fuerza del golpe. Sigue exigiendo que ninguno se atraviese.

**Falta:** trucos en el aire.

## 5 y 8 · Focos, cierres y mantenimiento

| Qué | Cómo |
|---|---|
| Focos | Postes con tres proyectores que iluminan la nieve de verdad. Se encienden solos al anochecer. Los de la base de las pistas llevan colchoneta |
| Circuitos | La Vaguada, La Solana, base y emergencia, independientes. Se eligen en el mando de luces de la base, junto a la enfermería |
| Averías | Un circuito puede fallar al anochecer. Se repara en su cuadro eléctrico y cuenta como trabajo del turno |
| Cierres | Los Enebros, La Solana, El Barranco, La Canal, El Tubo y el snowpark se cierran con cuerdas y cartel. Cierran solas por tormenta o por falta de luz, y tú puedes abrir o cerrar cada una en su entrada |
| Visitantes | Quien no ha entrado busca otra pista; quien ya está dentro termina |
| Cañones | Echan nieve de tarde a mañana y son obstáculos |
| Paneles | Hora, temperatura y pistas abiertas, al día |
| Guardado | Cierres, modo de luces y avería |

**Comprobado:** `node scripts/infra.mjs cierres`, `gente`, `noche` y `guardar`.

**Falta:** averías de otros equipos, acceso de servicio y material de mantenimiento que se use.

## 7 · Estación del valle

Edificio nuevo de 23 × 23 m y 10 m de altura junto a la telecabina, inspirado en tus fotos de Sierra Nevada y sin copiar marcas: hastial acristalado bajo un gran alero de madera, porche con rótulo, paneles claros y oscuros y zócalo de piedra. **Lo que se ve por fuera es lo que hay dentro**: los mismos muros, huecos y cubierta.

- **Dentro:** alquiler con botas y esquís, taquilla de forfaits, guardaesquís, mesas, plano, parte de nieve y tornos. Una galería acristalada lleva al andén. Se recorre andando, sin cargas ni saltos.
- **Función:** si has perdido los esquís, en el alquiler te dan unos de repuesto.
- **Gente:** taquillera, técnico de alquiler y control de accesos. Los visitantes entran, se sientan, se paran en los mostradores y pasan por los tornos hasta la cola de la telecabina. Al subir a la cabina caminan hasta su asiento; antes daban un salto de un metro.

**Comprobado:** `node scripts/estacion.mjs andar`, `gente` y `guardar`.

**Falta:** la estación de arriba sigue siendo la nave anterior. Los equipos de baja calidad gráfica llevan menos personal y no tienen el de este edificio.

## 7b · Telesilla Mirador

Sillas de cuatro plazas; arriba se baja por Los Enebros o por La Solana. Con polea en cada estación, pilonas, cable, barra que baja y sube y operadores. Las sillas frenan en la estación. Los visitantes hacen cola, suben en grupos, viajan con los esquís puestos y salen esquiando. Tú también puedes subir, y el viaje se guarda.

**Comprobado:** `node scripts/telesilla.mjs linea`, `gente`, `jugador` y `guardar`.

## 7c · Base de rescate ampliada

Un ala nueva de 25 × 18 m al norte del garaje viejo, que sigue en su sitio, igual que la casa, tu taquilla y la emisora. Los muros, huecos y cubierta son los mismos por fuera y por dentro. Se llega sin salir a la nieve: sala de descanso, garaje, galería acristalada y cochera. El pasillo no tiene cargas ni saltos.

- **Motos y taller:** dos portones, moto de reserva, otra en el elevador, camillas, banco y estantería donde repones el material. Si tu moto se ha quedado lejos, coges la de reserva; la que dejaste se recoge cuando nadie la ve.
- **Dormitorios:** dos, con cuatro literas cada uno. En la tuya, con el cartel rojo, duermes hasta mañana o echas una siesta de una hora. Mientras hay un aviso o el último barrido en marcha, no se puede.
- **Comedor:** cocina, mesas, plano de la estación y plan del día.
- **Vestuario:** duchas, taquillas, secabotas y esquís de repuesto si has perdido los tuyos.
- **Helipuerto elevado:** plataforma a 1,5 m sobre pilares, con red perimetral, balizas y rampa hacia la base. El helicóptero despega y se posa arriba. Las partidas antiguas lo recolocan encima.
- **Gente:** mecánica de motos, cocinera y un compañero comiendo. En calidad baja no están.
- **Ventisca:** ya no nieva ni entra niebla dentro de la base ni de la estación del valle.

**Comprobado:** `node scripts/base.mjs andar`, `usar`, `heli`, `gente` y `guardar`. Capturas y vídeos en `Docs/Capturas/v0.9/Mundo/11_base`.

**Falta:** las duchas y las taquillas del vestuario son solo mobiliario, los portones están siempre abiertos y dormir funde a negro, sin animación de tumbarse. La base tiene una sola planta.

## 12 · Mochila médica, esquís en cruz y trayectoria

Primera entrega del documento «ALPINE WEB — MASTER PROMPT» del 1 de enero de 2027: fase C completa en lo básico, señalización con esquís y base de la fase E.

**Mochila y atención.** La hoja de botones «Valorar / Material» ya no existe. Ahora cada paso se hace con las manos, en primera persona (V cambia de vista):

1. Arrodillarse, valorar al herido y escuchar lo que le pasa.
2. Dejar los esquís, quitarse la mochila, sostenerla y posarla en la nieve.
3. Recorrer la cremallera, levantar la tapa y ver los compartimentos.
4. Elegir con izquierda y derecha: férula, collarín, manta o vendaje. El objeto señalado sobresale de su hueco y es el mismo que se coge.
5. Ponerlo manteniendo la acción. Si no es el adecuado, el herido lo dice, se retira y vuelve a su sitio.
6. Cerrar, colgarse la mochila y recoger los esquís.

Lo puesto se queda en el herido: la férula y las vendas siguen el miembro, el collarín va al cuello y la manta cae sobre el cuerpo con pliegues. La mochila se puede dejar abierta en la nieve e irse: no se mueve, y la partida la recuerda. Es una representación, no una guía de primeros auxilios.

**Esquís en cruz.** A pie y ladera arriba del herido, «Clavar los esquís en cruz». Los visitantes frenan y abren la trazada. Hay que recogerlos para volver a esquiar.

**Experiencia, créditos y rangos.** Los créditos son la mitad de la experiencia. No hay compras con dinero y el material médico está siempre disponible.

| Hecho | XP |
|---|---|
| Rescate, según prioridad | 120, 160, 220 o 300 |
| Rescate limpio | 40 |
| Atención acertada a la primera | 30 |
| Accidente señalizado | 25 |
| Accidente comunicado | 20 |
| Pista revisada entera, una vez al día | 40 |
| Último barrido | 120 |
| Luz repuesta | 40 |
| Ronda de patrulla | 10 |

Seis rangos, de rescatista en prácticas a jefe de patrulla. En el vestuario, «Ver rango y equipo» da acceso a colores de esquís, uniforme, casco, mochila y moto. **Cambian el aspecto, no el rendimiento.** Cada hecho se paga una sola vez, también al cargar.

**Comprobado:** `node scripts/mochila.mjs` con `flujo`, `errores`, `guardado`, `cruz`, `carrera` y `tactil`; `tests/career.test.ts`; las ocho misiones completas. Capturas y vídeos en `Docs/Capturas/v0.9/Mundo/12_mochila`.

**Falta:** oxígeno, mascarilla y guantes; que un compañero ayude en la atención; conos y cierre temporal de la pista; experiencia por ayudar a compañeros; equipo nuevo con modelo propio, no solo color.

## 13 · Pacientes, mantas y camillas

Fase D del documento maestro.

**Subirlo a la camilla.** Antes, el herido aparecía en la camilla al soltar el botón. Ahora se ve entero, unos 25 segundos:

1. Con compañero, tú vas a la cabeza y él a los pies. Os agacháis, lo levantáis, lo lleváis en paralelo y lo pasáis por encima de la borda.
2. Sin compañero, lo arrastras por las axilas, lo apoyas al lado y lo metes desde el costado.
3. Coges la manta enrollada de la popa, te arrodillas, la despliegas y abrochas tres correas: pecho, cadera y piernas.

Basta con mantener la acción al principio; lo demás sigue solo. Mientras dura no se puede soltar al paciente para esquiar.

**Manta.** Cae sobre la silueta real de esa persona, con la férula, el collarín o las vendas que lleve, y se remete por los lados. Las correas pasan tensas por encima. Si ya llevaba la manta de la mochila, se usa esa. Va con él del trineo a la camilla de ruedas y a la ambulancia o al puesto médico.

**Camillas.** La de ruedas tiene barandillas, colchoneta en tres piezas, empuñaduras y ruedas con horquilla. El trineo lleva colchoneta, cuerda en las bordas y ganchos para la manta.

**Traspaso.** Los sanitarios sueltan las correas del trineo, lo pasan y vuelven a abrocharlo en la suya antes de moverla. La tripulación del helicóptero hace lo mismo cuando lo recoge de la nieve, y Bravo y Charlie también.

**Guardado.** Si cierras mientras lo subís, al continuar el paciente está en la nieve y se repite la carga; una vez dentro, sigue dentro. No se duplica nadie ni se repite la experiencia.

**Comprobado:** `node scripts/camillas.mjs` con `dos`, `solo`, `puesta`, `manta`, `entrega`, `aire`, `equipo`, `guardar` y `cancelar`, y `node scripts/relevo.mjs` con la ambulancia. Miden que ninguna parte del cuerpo pase de 5 m/s, que las manos queden a menos de 22 cm del agarre y que nada del cuerpo ni del material atraviese la manta. Capturas y vídeos en `Docs/Capturas/v0.9/Mundo/13_camillas`.

**Falta:** la botella de la camilla es decorativa; no se puede elegir entre llevarlo en brazos o en camilla; tu compañero ayuda a cargar, pero la manta y las correas las pones tú; la cámara de juego no encuadra la escena y a veces deja fuera a tu compañero.

## Documento maestro · qué queda

| Fase | Estado |
|---|---|
| A. Caídas y animaciones | Hecha antes (secciones de caídas y choques). Falta pulido |
| B. NPC y accidentes | Hecha antes. Falta más variedad |
| C. Mochila médica | Hecha, con lo que falta de la sección 12 |
| D. Pacientes y camillas | Hecha, con lo que falta de la sección 13 |
| E. Experiencia y progresión | Base hecha |
| F. Ambulancia y motos | Pendiente. Las piernas de los sanitarios sentados y los esquís de la moto siguen mal |
| G. Mundo y edificios | En parte hecha. Falta la estación de arriba |
| H. Gráficos | En curso, en `ALPINE_V09_VISUAL.md` |
| Tableta y preparación de la jornada | Pendiente |
| Multijugador | No existe. Necesitaría un servidor en tiempo real y cuentas, con coste mensual |

## Inicio del juego · pedido el 1 de enero de 2027

El turno empieza dentro de la base de rescate, delante de las taquillas. La bajada suelta desde la cima ya no está en ningún menú, tecla ni botón del mando, y las bajadas guardadas por versiones anteriores no se ofrecen al continuar. Con una partida guardada se sigue donde se dejó. Probado con teclado, pantalla táctil y mando simulado (`e2e.mjs`) y con `guardado.mjs libre`.
