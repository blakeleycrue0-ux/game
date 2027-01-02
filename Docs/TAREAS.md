# Tareas

Estados: **Pendiente** · **En curso** · **Hecho** (sin prueba específica) · **Probado** (con prueba automática o revisión de capturas) · **Falta pulido** (funciona, pero se nota).

Las tareas terminadas no se borran: cambian de estado.

## Resumen

El juego es ahora **Mountain Rescue**: base transitable, patrullero nuevo y seis misiones que se completan de principio a fin. **Falta probarlo en un iPhone real**: todo se ha comprobado en un contenedor sin tarjeta gráfica, así que no hay medida de fotogramas por segundo.

## v0.9 · Mountain Rescue Operations

Seis fases, con su estado detallado en `Docs/ALPINE_V09_PROGRESO.md`.

| Fase | Estado |
|---|---|
| 1. Radio con voz, alarma general e incidencias simultáneas | Probado con pruebas automáticas y capturas. Falta la revisión del usuario |
| 2. Física, colisiones y accidentes | Pendiente |
| 3. Población, conversaciones y equipos con funciones | Pendiente |
| 4. Centro médico y vehículos | Pendiente |
| 5. Telesillas y clima | Pendiente |
| 6. Jornada y eventos | Pendiente |

Mejoras de interacción en paralelo (rama `claude/alpine-v0.9-interacciones`), con su estado en `Docs/ALPINE_V09_INTERACCIONES.md`: helicóptero y ambulancia (rama `claude/alpine-v0.9-ambulancia`) hechos y pendientes de tu aprobación; telecabinas, equipos, telesillas, animaciones médicas e instalaciones, pendientes.

Mundo abierto (rama `claude/alpine-v0.9-mundo`): guardado automático, choques, redes y colchonetas hechos, a falta de tu aprobación; lo demás, en `Docs/ALPINE_V09_MUNDO.md`. Después va el realismo visual: `Docs/ALPINE_V09_VISUAL.md`.

## Las diez fases del documento maestro · 2 de enero de 2027

| Fase | Qué incluye | Estado | Qué falta o no se ha comprobado |
|---|---|---|---|
| 1. Progresión | Niveles hasta el 100, nueve rangos, créditos y equipo que se consigue | Probado | |
| 2. Cuentas | Cuenta, partida en la nube, perfil | Publicado | Recuperar contraseña y elegir entre dos partidas: solo probado en local |
| 3. Gente y seguridad | Choques, accidentes, avisos reales y visitantes que reaccionan | Probado | |
| 4. Vehículos | Dos furgonetas, dos todoterrenos, pisapistas, moto, ambulancia y helicóptero. Se conducen todos menos el helicóptero, en el que se va a bordo | Probado | La puerta lateral de la Sprinter no se abre: el modelo viene de una pieza |
| 5. Personas | Estaturas, ropa, gestos y miradas | Probado | El habla de la gente del pueblo es texto, sin voz |
| 6. Rutinas | Jornadas por oficio; fuera de hora no hay nadie | Probado | |
| 7. Base | Edificio central de tres plantas con ascensor | Probado | |
| 8. Zona baja | Pueblo, dos hoteles, tiendas, cafetería, restaurante, hospital, carretera y aparcamiento | Probado | |
| 9. Montaña | La Loma (roja, 637 m), La Umbría (azul, 409 m), restaurante La Collada, cinco sectores de patrulla y señales | Probado: `node scripts/montana.mjs pistas`, `collada`, `atascos.mjs` | |
| 10. Misiones y tableta | 22 tipos de aviso, cinco operaciones especiales, plano sin espejo con la zona baja ampliada y pestaña de progreso | Probado: `tareas.mjs`, `reparto.mjs`, `misiones.mjs op-alud op-codigo`, `montana.mjs tableta` | Las frases nuevas de la radio salen en texto, sin voz grabada |

Publicado el 2 de enero de 2027, despliegue `6b38f87df0897e83247d9748`, versión `db76029`. `node scripts/en_vivo.mjs`: 9 de 9.

Fallos encontrados y corregidos en la última vuelta de pruebas:

- El plano salía en espejo, con el este y el oeste cambiados. Ahora coincide con el terreno, en la tableta y en los carteles.
- Un árbol junto a la camilla podía dejar bloqueado al patrullero. Ahora arrima él la camilla: 0 bloqueos en 36 intentos junto a árboles, frente a 2 antes.
- La pisapistas daba un salto de 3,3 m al cambiar de maniobra. Ya no salta.
- Con los esquís puestos se podía quedar encajado entre rocas. Ahora sale a pasitos de lado.
- Un sombreador no compilaba en el descenso de prueba.
- Los edificios se dibujaban enteros desde cualquier sitio. Partidos por zonas, hay cerca de un millón de triángulos menos por imagen.

| Zona (calidad media) | Web anterior | Esta versión |
|---|---|---|
| Base | 858.000 triángulos | 1.144.000 |
| Pista azul | 1.264.000 | 1.345.000 |
| Este, hacia el valle | 1.321.000 | 1.105.000 |
| Oeste del valle | 1.416.000 | 1.336.000 |
| Pueblo | 1.123.000 | 1.290.000 |
| Hospital | 932.000 | 866.000 |

Medido con `node scripts/carga.mjs`.

Nada de esto se ha comprobado en un iPhone, con un mando DualSense real ni con una tarjeta gráfica: el contenedor dibuja por programa, así que no hay medida de fotogramas por segundo.

## Entrada nueva · 2 de enero de 2027

| Tarea | Estado |
|---|---|
| Intro con imágenes del juego que hace de carga | Probado |
| Portada en el helipuerto, menú limpio y paneles de Controles, Créditos y Privacidad | Probado |
| Cuenta obligatoria: crear, entrar, confirmar, recuperar, cerrar sesión y borrar | Publicado. Registro, entrada, cierre por borrado y contraseña errónea probados en la web; recuperar y confirmar, solo en local |
| Partida en la nube y elección entre dos partidas | Publicado. Guardar y cargar en otro navegador, probado en la web; elegir entre dos partidas, solo en local |
| Estadísticas y panel privado | Publicado y recibiendo datos |
| Publicación | 2 de enero de 2027, despliegue `6b38c2244e5ee5544d0ddca7`. Comprobación: `node scripts/en_vivo.mjs` |

Auditoría completa en `Docs/AUDITORIA.md`; cuentas en `Docs/CUENTAS.md`.

## Orden actual · pedido el 31 de diciembre de 2026

| Orden | Tarea | Estado |
|---|---|---|
| 1 | Más NPC y mundo vivo | Probado. Falta tu aprobación |
| 2 | Caídas, recuperación y esquís que se sueltan | Probado. Falta tu aprobación |
| 3 | Snowpark | Probado. Falta tu aprobación |
| 4 | Más pistas, conectadas y distintas, que se abren y cierran | Probado. Falta tu aprobación |
| 5 | Estación del valle y telesilla | Probado. Falta tu aprobación. La estación de arriba sigue como estaba |
| 6 | Focos, señales y mantenimiento | Probados focos, cierres, paneles y cañones. Faltan más averías y trabajos |
| 7 | Realismo gráfico avanzado (`Docs/ALPINE_V09_VISUAL.md`) | En curso. Hechos los rayos de sol; quedan casi todos los bloques |
| 8 | Mochila médica, esquís en cruz y experiencia (documento maestro, fases C y E) | Probado. Falta tu aprobación. Resto en `Docs/ALPINE_V09_MUNDO.md` |
| 9 | Pacientes, mantas y camillas (documento maestro, fase D) | Probado. Falta tu aprobación. Resto en `Docs/ALPINE_V09_MUNDO.md` |

## Las siete prioridades generales de realismo · pedidas el 1 de enero de 2027

| Orden | Prioridad | Estado |
|---|---|---|
| 1 | Personas y animaciones | En curso. Hay captura de movimiento al levantarse; el resto del movimiento sigue hecho por código |
| 2 | Física de esquí, gravedad, choques y caídas | Probado. Falta tu aprobación |
| 3 | Mundo abierto vivo, con rutinas que se guardan | En curso. Visitantes y personal probados; faltan más oficios y zonas |
| 4 | Arquitectura, interiores, base y estación de telecabinas | En curso. Estación del valle y base de rescate ampliada con helipuerto elevado, probadas; falta el restaurante |
| 5 | Iluminación y materiales | Pendiente. Detalle en `Docs/ALPINE_V09_VISUAL.md` |
| 6 | Vehículos y material de rescate con interacción física | En curso. Ambulancia y camilla probadas; falta el resto |
| 7 | Radio, emergencias, misiones abiertas y jornadas | En curso. Fase 1 de la v0.9 probada; faltan las siguientes |

## Prioridades pendientes · pedidas el 31 de diciembre de 2026

Versión estable de partida: `v0.8-rescate` (copia jugable en `jugar/anteriores/mountain-rescue-v0.8.html`). Está en prueba por el usuario: ambulancia, radio, helicóptero, animaciones y mundo abierto. No se empieza ninguna de estas tareas hasta recibir sus notas y las fotografías de Sierra Nevada.

Ninguna se marca como completada por añadir elementos superficiales.

| Orden | Prioridad | Estado | Qué hay hoy en el juego |
|---|---|---|---|
| 1 | Animaciones humanas de calidad, no movimientos robóticos | Pendiente | Movimiento hecho por código, sin captura de movimiento |
| 2 | Tratamientos médicos con equipamiento visible sobre los pacientes | Pendiente | El material se elige y calma al paciente, pero no se ve colocado sobre él |
| 3 | Ambulancia con interior realista y evacuación animada | Pendiente | Interior básico y evacuación con camilla; faltan detalle realista y animaciones de calidad |
| 4 | Base de rescate mucho más grande, con dormitorios, garajes y helipuerto elevado | Verificada automáticamente y visualmente. Falta tu aprobación | Ala norte de 25 × 18 m unida por dentro a la casa, y plataforma a 1,5 m con rampa (`scripts/base.mjs`) |
| 5 | Restaurante alpino grande, explorable y lleno de NPC | Pendiente | No existe |
| 6 | Telecabinas realistas y telesillas con operadores y pasajeros | Pendiente | Telecabina en marcha; no hay telesillas |
| 7 | Mundo abierto con muchos más NPC y rutinas naturales | Pendiente | Pocos NPC, con rutinas sencillas |

## Prioridad 1 · Mando de PS5

**Pendiente de verificar con un DualSense físico.** "Probado" significa aquí con un mando simulado por programa.

| Tarea | Estado | Nota |
|---|---|---|
| Detección, primera pulsación y desconexión | Probado | Mando simulado. Al desconectarse, pausa |
| Giro, bola, freno, salto, cámara, recuperarse, interactuar, pausa y recentrar | Probado | Mando simulado, en disposición estándar y sin remapear |
| Zonas muertas configurables y respuesta progresiva | Probado | Pruebas numéricas |
| Menús con el mando | Probado | Mando simulado |
| Vibración | Hecho | Sin comprobar |
| DualSense real en Chrome y Safari del Mac | Pendiente | Lo prueba el usuario |

## Realismo · Diciembre de 2026

"Probado" es con capturas dentro del juego y, donde se indica, con medida o robot. El tacto en vivo lo juzga el usuario.

| Tarea | Estado | Nota |
|---|---|---|
| Rescatista: tejido mate, casco, gafas, reposo, arranque, parada y giro con peso | Probado | Capturas |
| Pies sin patinar | Probado | Medido: 0,3 mm por fotograma de media andando; hasta 11 mm en medias vueltas |
| Física del esquí: canto progresivo, carga, derrape que luego muerde, frenada, aire y aterrizaje | Probado | 17 pruebas y seis misiones; falta juzgar el tacto |
| Interior de la base: operaciones, enfermería, descanso, taquillas y garaje | Probado | Capturas y misiones |
| Exterior: máquina pisanieves, leña, combustible, vallas, señales, antena, huellas y roderas | Probado | Capturas |
| Nieve con relieve, zonas pisadas y montones | Probado | Capturas |
| Bosque: alerces, troncos secos, tocones, matas, hierba, piedras y troncos caídos | Probado | Capturas y robot |
| Plantas y ramas que se apartan al pasar | Hecho | Falta verlo en movimiento |
| Helicóptero y moto rehechos | Probado | Capturas; la cabina del helicóptero no tiene interior visible |
| Luz, oclusión ambiental y garaje iluminado | Probado | Capturas; la oclusión solo en calidad alta |
| Rendimiento | Falta pulido | Calidad alta: unos 450 dibujados y 1,85 M de triángulos en pista (antes 420 y 1,38 M). Fotogramas por segundo sin medir en un equipo real |

## Siguientes fases, en este orden

| Tarea | Estado |
|---|---|
| Telesilla: estaciones redondeadas, pilonas, cable, sillas, embarque y desembarque | Pendiente, después de la prueba con el mando |
| Panel de control, parada de emergencia y averías simuladas | Pendiente |
| Helicóptero como primera misión guionizada | Hecho: ver «Helicóptero SMURD» |
| Pulido de luz, animación, sonido, física y rendimiento | Pendiente |

## Mountain Rescue · A. Imagen

| Tarea | Estado | Nota |
|---|---|---|
| Relieve lejano con datos reales de los Alpes | Probado | Capturas |
| Pista pisada, nieve polvo, hielo, rocas, carteles | Probado | Capturas |
| Telecabina en marcha con estaciones y cabinas | Probado | Capturas |
| Pista de servicio | Falta pulido | Es sencilla |
| Fundido de árboles cercanos | Falta pulido | Ya no hay punteado junto a la cámara; queda algo en el cambio de detalle a media distancia |
| Interior de la base | Probado | Rehecho en la fase de realismo |

## Mountain Rescue · B. Patrullero

| Tarea | Estado | Nota |
|---|---|---|
| Uniforme, casco, mochila, radio, botas y esquís | Probado | Capturas |
| Andar, correr, esquiar, frenar, saltar, caer, arrodillarse, radio, remolcar | Falta pulido | Funcionan; falta juzgar el movimiento en vivo |

## Mountain Rescue · C. Base y primera misión

| Tarea | Estado | Nota |
|---|---|---|
| Operaciones, taquillas, material, enfermería y descanso con uso | Probado | La taquilla, con teclado simulado; el resto, dentro de las misiones o sin prueba propia |
| Esquiador herido, completa | Probado | 3:03 con el robot de pruebas |
| Resultado, siguiente aviso, volver o repetir | Probado | "Repetir" está Hecho, sin prueba propia |

## Mountain Rescue · D. Ampliación

| Tarea | Estado | Nota |
|---|---|---|
| Persona perdida, zona aislada, helicóptero, tormenta y telecabina | Probado | El robot completa las cinco |
| Moto de nieve y camilla remolcada | Probado | Conducción sin juzgar en vivo |
| Helicóptero automático | Probado | No se pilota |
| Tormenta | Probado | Niebla, viento y copos; sin aludes |
| Esquiadores, compañeros y personal | Hecho | Tres esquiadores activos y unas diez personas |
| Máquina pisapistas | Pendiente | |
| Ampliar el mapa | Pendiente | |

## Mountain Rescue · Rendimiento

| Tarea | Estado | Nota |
|---|---|---|
| Medidor `?fps` | Hecho | |
| Carga de dibujo | Probado | Hasta 441 llamadas y 837.000 triángulos en las capturas |
| Lógica por fotograma | Probado | 0,05 ms en el contenedor, en la base |
| Fotogramas por segundo en iPhone | Pendiente | Necesita el aparato |

---

Lo que sigue es la primera versión, solo de esquí. Se conserva en `jugar/anteriores/vertiente-v0.1.html`.

## Fase 1 · Base

| Tarea | Estado | Nota |
|---|---|---|
| Proyecto, compilación y archivo único | Probado | `jugar/vertiente.html`, 854 KB |
| Teclado | Probado | |
| Táctil | Probado | iPhone 13 emulado; falta uno real |
| Pausa, reinicio, meta y mejor tiempo | Probado | El guardado del mejor tiempo está Hecho, sin prueba propia |

## Fase 2 · Montaña

| Tarea | Estado | Nota |
|---|---|---|
| Cima, pista principal y meta | Probado | 74 s en piloto automático, sin caídas |
| Variante por el bosque | Probado | 96 s en piloto automático, sin caídas |
| Fuera de pista | Hecho | Nieve más lenta, relieve y pasos entre árboles |
| Saltos de pista | Probado | Entre 0,75 y 1,82 s en el aire |
| Rocas | Falta pulido | Correctas de lejos, simples de cerca |
| Montañas lejanas y cielo | Probado | Revisado en capturas |

## Fase 3 · Bosque

| Tarea | Estado | Nota |
|---|---|---|
| Unos 34.000 árboles, 8 modelos de varias coníferas | Probado | Bosque a ambos lados en cada tramo de 60 m |
| Tres niveles de detalle con fundido | Falta pulido | El fundido usa un punteado visible si te fijas |
| Corteza y ramas con volumen | Falta pulido | Las ramas tocando la cámara se ven oscuras y granuladas |
| Colisión con troncos | Probado | 560 choques contra árboles reales, de 6 a 29 m/s: ninguno se atraviesa y siempre se levanta. A poca velocidad solo frena |

## Fase 4 · Imagen

| Tarea | Estado | Nota |
|---|---|---|
| Nieve pisada, nieve virgen y luz fría | Probado | Sin zonas quemadas en capturas |
| Sombras de árboles y esquiador | Probado | |
| Huellas y nieve levantada | Probado | |
| Interfaz | Probado | Horizontal y vertical |

## Fase 5 · Tacto

| Tarea | Estado | Nota |
|---|---|---|
| Inercia, pendiente, giro suave y derrape | Probado | 83 km/h normal, 104 km/h agachado |
| Frenada | Probado | De 65 km/h a parado en unos 46 m |
| Animación: reposo, remar, giro, freno, bola, salto, caída, levantarse | Falta pulido | Fluida en medidas y capturas; falta verla en vivo |
| Cámara | Falta pulido | Suavizada; falta juzgar el mareo en vivo |
| Sonido sintetizado | Hecho | **Nadie lo ha escuchado todavía** |

## Fase 6 · Rendimiento

| Tarea | Estado | Nota |
|---|---|---|
| Tres calidades y resolución adaptativa | Hecho | La adaptación no se ha visto actuar en un aparato real |
| Coste de la lógica | Probado | 0,055 ms de media por fotograma en el contenedor |
| Fotogramas por segundo en iPhone y Mac | Pendiente | Necesita los aparatos |

## Helicóptero SMURD

Modelo de solid3DDD (CC BY 4.0). El anterior se conserva: `?heli=antiguo`. La versión completa de antes está en `jugar/anteriores/mountain-rescue-v0.4.html` (etiqueta `v0.4-realismo`).

| Tarea | Estado | Nota |
|---|---|---|
| Leer e inspeccionar el GLB | Hecho | 23 mallas, 199.820 triángulos, 4 materiales, 9 texturas de 1024, sin animaciones; rotores, turbinas y puertas separados |
| Sustituir el modelo, con escala, orientación y altura | Probado | Capturas de cerca, a media distancia y en vuelo; los patines apoyan con menos de 4 cm de error |
| Materiales: pintura, cristal, metal, interior | Probado | Capturas. Falta verlo en una pantalla real |
| Rotores principal y de cola, y turbinas | Probado | Giran en sus ejes; a plena vuelta se ve el disco borroso |
| Ocho estados, de apagado a motor apagándose | Probado | `scripts/vuelo.mjs`: 20 s de arranque y 30 s de parada |
| Vuelo: despegue, crucero, frenada, estacionario y toma | Probado | Se inclina para acelerar; 3,5 m/s² y 17° como máximo; toca a 0,45 m/s |
| No atraviesa el suelo ni da saltos | Probado | 0 fallos en dos idas y vueltas medidas a 60 Hz |
| Nieve levantada por el rotor | Probado | Según altura y potencia; desaparece a 20 m. Usa la misma reserva de partículas |
| Sombra en vuelo | Probado | Silueta real, más borrosa con la altura |
| Fuselaje sólido a pie, con esquís y en moto | Hecho | La cámara tampoco lo atraviesa |
| Misión «Vuelo de rescate» | Probado | El robot la completa: aviso, embarque, vuelo, atención, regreso y parada. También en el menú |
| Rendimiento frente al anterior | Probado | Cerca, unos 130.000 triángulos más; en pista, casi igual. Tiempos solo por software |
| Sonido por estado y distancia | Falta pulido | Sintetizado por código; nadie lo ha escuchado |
| Grabaciones reales de helicóptero | Pendiente | Hace falta una fuente con licencia utilizable |
| Fotogramas en iPhone | Pendiente | Necesita el aparato (`?fps`) |
| Tripulación, camilla a bordo, cabrestante, médico | Pendiente | Aplazado a propósito. La carga del paciente es un fundido |

## Estación, telecabina y vida · 31 de diciembre de 2026

Punto de restauración anterior: etiqueta `v0.5-helicoptero` y `jugar/anteriores/mountain-rescue-v0.5.html`.

| Tarea | Estado | Nota |
|---|---|---|
| Fotografías de Sierra Nevada | Pendiente | No han llegado con el mensaje. La fachada definitiva depende de ellas |
| Estaciones cerradas con acero, piedra, vidrio, tejado y maquinaria | Hecho | Diseño propio provisional, no copia de Al-Ándalus. Una planta |
| Cabinas que entran, frenan, abren, cierran y salen | Probado | `scripts/telecabina.mjs`: no se tocan, no cruzan paredes ni suelo |
| Entrar a pie, embarcar, viajar, salir | Probado | Sin fundidos, en los dos sentidos. El viaje se puede acelerar |
| Vestíbulo, taquillas, información, rampas, dos niveles | Pendiente | Con las fotografías |
| Otros remontes, más pistas y servicios repartidos | Pendiente | |
| Visitantes con ciclo completo y sin reapariciones | Probado | 10 min simulados: 0 saltos, 0 atascos, todos completan el ciclo |
| Caminar con arranque, frenada y giro progresivos (visitantes y compañeros) | Hecho | |
| Animaciones de personaje profesionales | Pendiente | Siguen siendo por código |
| Día y noche: sol, sombras, crepúsculo, luces, frontal | Probado | Una jornada dura unos 25 min. Las sombras de montañas lejanas se desvanecen al alejarse la hora |
| Jornada: apertura, cierre, último barrido, día siguiente | Probado | `scripts/jornada.mjs` |
| Radio con prioridad y punto; avisos sin fin | Hecho | Siete avisos distintos, que se repiten |
| Interiores: suelos por sala, rodapié, conductos, cables, sombra de contacto | Hecho | Falta pulido: muebles aún sencillos |
| Física de esquí, choques y colisiones | Sin cambios | Pasan las pruebas de antes |
| Fotogramas en iPhone y Mac | Pendiente | Necesita los aparatos (`?fps`) |
| Grabaciones reales (helicóptero, viento, pisadas, telecabina) | Pendiente | BigSoundBank pide que las IA no descarguen sus audios, Freesound veta la búsqueda automática y Wikimedia Commons rechaza las peticiones (429). Hace falta que alguien baje los archivos a mano |

## Operación realismo y rescate · 31 de diciembre de 2026

Punto de restauración anterior: etiqueta `v0.7-antes-rescate` y `jugar/anteriores/mountain-rescue-v0.6.html`. Evidencias: [`Docs/Capturas`](Capturas/README.md).

| Tarea | Estado | Nota |
|---|---|---|
| Nieve que levanta el rotor, balizas y focos | Probado | Falta que lo mire el usuario en su pantalla |
| Radio con respuestas, estado del paciente, apoyo y transporte | Probado | Solo texto y sonidos. No hay voces |
| Hueco para voces grabadas | Hecho | `Docs/RADIO.md`. Sin probar con una grabación real |
| Misión de ambulancia, de la llamada a seguir jugando | Probado | El robot la completa entera |
| Entrega en el puesto médico y al helicóptero con camilla | Probado | Sustituye al fundido anterior |
| Avisos en cualquier punto, sin volver a la base | Probado | El rescate termina donde estés |
| Ritmo del día configurable | Probado | En el menú de pausa |
| Marcha atrás de la moto | Probado | No funcionaba. Corregida |
| Ponerse y quitarse los esquís con gesto | Probado | Los esquís van a la espalda |
| Esprintar, agacharse, huellas y derrape | Hecho | Animaciones por código, sin captura de movimiento |
| Snowboarders y material de los visitantes | Probado | 3 de cada 8 llevan tabla |
| Taquilla, esquieros, bancos y cabinas amuebladas | Hecho | |
| Fachada según fotografías de Sierra Nevada | Pendiente | Las fotografías siguen sin llegar |
| Bosque: alturas, árboles jóvenes, nieve y luz en las copas | Hecho | |
| Interior de la base e iluminación general | Falta pulido | Sin cambios en esta entrega |
| Grabaciones reales de sonido | Pendiente | Las páginas permitidas no admiten descarga automática |
| Fotogramas en iPhone, Mac y Chromebook | Pendiente | Necesita los aparatos (`?fps`) |
| DualSense real | Pendiente | Solo probado con un mando simulado |

## Errores detectados

| Error | Estado |
|---|---|
| Los saltos no despegaban | Corregido |
| Mantener un giro hacía dar la vuelta entera | Corregido |
| El esquiador arrancaba solo en la cima | Corregido |
| Árboles lejanos azul oscuro | Corregido |
| Velocidad y "Sonido activado" ilegibles sobre la nieve | Corregido |
| La prueba de choque elegía un árbol fuera de los límites | Corregido (fallaba la prueba, no el juego) |
| Ventanas de la base invisibles | Corregido |
| Un pico asomaba bajo las personas vistas de lejos | Corregido |
| Un toque muy corto en el botón de acción se perdía | Corregido |
| El plano salía deformado en vertical | Corregido |
| La entrega con la moto exigía acercarse demasiado | Corregido |
| Los niveles de detalle del helicóptero salían vacíos y desaparecía en vuelo | Corregido |
| En laderas de unos 37° algún choque con un árbol frenaba sin caída | Corregido |
| La moto no daba marcha atrás y se quedaba contra los árboles | Corregido |
| La carretera se hundía en los cruces | Corregido |
| Añadir la carretera cambiaba de sitio y color el bosque entero | Corregido |
| El detalle de las cabinas se dibujaba en toda la línea | Corregido |
| Al frenar fuerte, la nube de nieve tapaba al esquiador | Corregido |
| Primer fotograma con un pico de 8 ms de lógica | Abierto, sin efecto visible |

## Siguiente paso recomendado

Probar la bajada con el DualSense y anotar giro, freno, salto y cámara. Con eso ajustado, empezar el telesilla.

También queda jugar "Esquiador herido" en un iPhone con `?fps` y apuntar fotogramas, comodidad de la palanca y mareo de la cámara. Después, por orden:

1. Ajustar calidad, giro y cámara con esas notas.
2. Escuchar y equilibrar el sonido: nadie lo ha oído todavía.
3. Pulir animaciones, interior de la base y fundido de los árboles.
4. Pisapistas y más esquiadores.
5. Ampliar el mapa.
