# Radio: cómo funciona y cómo cambiar las voces

**Todos los mensajes de radio tienen voz.** Son voces **sintéticas**, generadas en un ordenador con Piper, sin servicios de pago ni conexión. **No son grabaciones de personas.** Los archivos van dentro del juego, así que suenan igual en cualquier navegador y no dependen de la voz del dispositivo (no se usa `SpeechSynthesis`).

## Cómo suena un mensaje

- **Turno de palabra** (`src/core/air.ts`): nunca hablan dos a la vez. Hay cuatro prioridades: charla, equipos, misión y crítica. Una emergencia crítica corta lo que se esté diciendo; lo cortado se repite una sola vez. La charla no hace cola y los mensajes de equipos caducan al minuto.
- **Canales** (`src/core/audio.ts`): emisora cercana, emisora de montaña (menos señal y más ruido), tu propia voz, cara a cara (sin filtro) y megafonía de la base (con eco, se pierde al alejarte).
- **Apertura y cierre de canal**, ruido moderado, ambiente más bajo mientras alguien habla y un limitador en la salida para que nada sature.
- **Ajustes**, en el menú «Radio y avisos»: volumen, voces sí o no, subtítulos y frecuencia de los avisos. Sin voces, los subtítulos quedan siempre activos.

## Reparto

| Quién | Voz de Piper | Tono |
|---|---|---|
| Central, operadora, megafonía, puesto médico, equipo médico, pasajera | `es_ES-sharvard-medium`, voz femenina | según el personaje |
| Alfa (tú), accidentado | `es_ES-davefx-medium` | original; algo más agudo |
| Bravo, remontes, mecánico, sanitario, compañero | `es_MX-ald-medium` | según el personaje |
| Charlie, apoyo, accidentada | `es_MX-claude-high` | según el personaje |
| Piloto, ambulancia, pasajero | `es_ES-sharvard-medium`, voz masculina | según el personaje |

Con cinco voces base para 19 personajes, algunos se parecen. Autores y licencias, en `Docs/RECURSOS.md`.

## Poner tus propias grabaciones

1. Graba la frase y guárdala en `src/assets/voces/` con el nombre de la tabla, en `mp3`, `m4a`, `ogg` o `wav`. Borra el `mp3` sintético del mismo nombre.
2. Ejecuta `python3 scripts/voces.py` como se indica abajo, para actualizar `duraciones.json`. No toca los archivos que ya existen.
3. Ejecuta `npm run build`.

También vale grabar el mensaje entero: el juego busca primero el texto completo y, si no está, frase a frase. El nombre de cualquier texto sale con `game.voiceId('Central', 'texto exacto')` en la consola, abriendo el juego con `?dev`. Usa solo grabaciones tuyas o con licencia compatible y anótalas en `Docs/RECURSOS.md`.

## Regenerar las sintéticas

```bash
node scripts/voces.mjs catalogo.json
```

```bash
python3 scripts/voces.py catalogo.json CARPETA_MODELOS src/assets/voces
```

El primero recorre el código, saca las frases, escribe la tabla y avisa si alguna no tiene voz. El segundo genera las que falten. Con un modelo Whisper como cuarto argumento, transcribe cada una y repite las que no se entiendan. Los modelos no están en el repositorio.

## Frases fijas

<!-- frases -->

| Archivo | Quién | Frase |
|---|---|---|
| `accidentada_klbprh` | Accidentada | ¡Aquí! |
| `accidentada_zysf2h` | Accidentada | ¡Estoy aquí! |
| `accidentada_ztgej3` | Accidentada | Creía que no vendría nadie. |
| `accidentada_189o1u5` | Accidentada | Estoy mareada y tiritando. |
| `accidentada_1ohk9oc` | Accidentada | Llevo una hora quieta y ya no siento las manos. |
| `accidentada_a9bmpk` | Accidentada | No me he golpeado. |
| `accidentada_13gico6` | Accidentada | No puedo más. |
| `accidentada_134nlk9` | Accidentada | Ya entro en calor. |
| `accidentado_klbprh` | Accidentado | ¡Aquí! |
| `accidentado_zysf2h` | Accidentado | ¡Estoy aquí! |
| `accidentado_gfttw4` | Accidentado | Aguanta. |
| `accidentado_ebp1xi` | Accidentado | Así aguanto mucho mejor. |
| `accidentado_1v3jwx9` | Accidentado | Así no se mueve. |
| `accidentado_vaoxn7` | Accidentado | Con esto ya me apaño. |
| `accidentado_1jbub7f` | Accidentado | De acuerdo. |
| `accidentado_vrpeaw` | Accidentado | El resto está bien. |
| `accidentado_1mgimv4` | Accidentado | Estoy helado. |
| `accidentado_t6zczv` | Accidentado | Gracias. |
| `accidentado_1drc2fp` | Accidentado | He dado contra un poste. |
| `accidentado_36p56x` | Accidentado | He oído un crujido en la pierna derecha. |
| `accidentado_bopqhk` | Accidentado | La mano la muevo. |
| `accidentado_1aw6q0k` | Accidentado | La rodilla se ha hinchado muchísimo. |
| `accidentado_19oitaj` | Accidentado | Lo noto muy hinchado y no puedo apoyarlo. |
| `accidentado_1epmap2` | Accidentado | Me cuesta mover los dedos. |
| `accidentado_k75uga` | Accidentado | Me da miedo seguir bajando. |
| `accidentado_rvrafr` | Accidentado | Me duele el cuello al girar. |
| `accidentado_1s5l4ol` | Accidentado | Me duele el cuello. |
| `accidentado_1vwcmo1` | Accidentado | Me duele la espinilla al apoyar. |
| `accidentado_17usx45` | Accidentado | Me duele mucho la espalda. |
| `accidentado_st6zd1` | Accidentado | Me han golpeado por detrás. |
| `accidentado_yjmaeg` | Accidentado | Me he hecho daño en la muñeca y en el codo. |
| `accidentado_1ajs059` | Accidentado | Me he torcido la rodilla contra un tocón. |
| `accidentado_12qskwh` | Accidentado | Me hormiguean los dedos. |
| `accidentado_10iad74` | Accidentado | Me quedo quieto. |
| `accidentado_hqtnv2` | Accidentado | Mejor. |
| `accidentado_pbwhlz` | Accidentado | Mucho mejor así. |
| `accidentado_18q8dhl` | Accidentado | No lo muevo. |
| `accidentado_hb1636` | Accidentado | No me muevo. |
| `accidentado_1rb8gxz` | Accidentado | No me sueltes. |
| `accidentado_37mktm` | Accidentado | No puedo apoyarla. |
| `accidentado_1047qzr` | Accidentado | No puedo bajar. |
| `accidentado_ymhhvf` | Accidentado | No sabía si me veríais. |
| `accidentado_gt1l3y` | Accidentado | No veía nada y me senté a esperar. |
| `accidentado_1u39oic` | Accidentado | Qué alivio. |
| `accidentado_1op1qfd` | Accidentado | Se me ha doblado el tobillo dentro de la bota. |
| `accidentado_xjcj8e` | Accidentado | Solo es la rodilla. |
| `accidentado_meqt7f` | Accidentado | Vale. |
| `accidentado_1rwjf0o` | Accidentado | Ya no late tanto. |
| `accidentado_17chx9t` | Accidentado | Ya puedo moverme un poco. |
| `ambulancia_1h2piej` | Ambulancia | Ambulancia en el punto de recogida. |
| `ambulancia_drrizm` | Ambulancia | Llegamos en menos de un minuto. |
| `ambulancia_1u6g76w` | Ambulancia | Llegamos en un par de minutos. |
| `ambulancia_1x3qvhv` | Ambulancia | Paciente a bordo. |
| `ambulancia_1pgi4dx` | Ambulancia | Preparamos la camilla. |
| `ambulancia_1o0wirs` | Ambulancia | Salimos hacia el hospital. |
| `apoyo_vqetb1` | Apoyo | Dejo cuerdas y arneses debajo de la cabina. |
| `apoyo_400zd` | Apoyo | Os espero allí. |
| `apoyo_1wm94m3` | Apoyo | Recibido, subo la camilla y material de repuesto. |
| `apoyo_16ysplj` | Apoyo | Recibido, subo la camilla. |
| `apoyo_1lcr26l` | Apoyo | Te dejo material en el punto. |
| `apoyo_yurbf3` | Apoyo | Te he dejado una bolsa completa en la próxima camilla. |
| `bravo_1mxr5lq` | Bravo | Bajamos al puesto médico. |
| `bravo_53rfed` | Bravo | Bravo en el punto. |
| `bravo_tp035m` | Bravo | Bravo queda disponible. |
| `bravo_12eagdz` | Bravo | Bravo sale hacia el punto. |
| `bravo_22vd8w` | Bravo | Dolor de cuello. |
| `bravo_1knymv7` | Bravo | Empezamos la valoración. |
| `bravo_14wedz6` | Bravo | Equipo Bravo preparado. |
| `bravo_lnpt41` | Bravo | Es una contusión. |
| `bravo_tovo1m` | Bravo | Inmovilizamos. |
| `bravo_1k9vonr` | Bravo | Lo abrigamos. |
| `bravo_lzibdx` | Bravo | Lo inmovilizamos. |
| `bravo_1vizukd` | Bravo | Motores en marcha. |
| `bravo_1lobr5t` | Bravo | Necesitamos el helicóptero en el punto. |
| `bravo_zdfibk` | Bravo | Paciente a bordo del helicóptero. |
| `bravo_1ku42s1` | Bravo | Paciente en la camilla. |
| `bravo_1du0nsf` | Bravo | Paciente entregado. |
| `bravo_1c66kd9` | Bravo | Posible fractura de pierna. |
| `bravo_jw0slb` | Bravo | Principio de hipotermia. |
| `bravo_1o99u05` | Bravo | Recibido, Central. |
| `bravo_1nm3m3e` | Bravo | Vendamos. |
| `central_1c4rusb` | Central | ¿Lo haces tú? |
| `central_x54c3k` | Central | Accidente en la ladera oeste, lejos de la pista. |
| `central_1rkxvzj` | Central | Adelante, Alfa. |
| `central_7ft2im` | Central | Alfa, ¿a quién enviamos? |
| `central_1tdln0x` | Central | Alfa, ¿cómo está el paciente y qué transporte necesitas? |
| `central_2fd4ob` | Central | Alfa, dame el parte final. |
| `central_19wkb` | Central | Ambulancia en camino al punto de recogida del valle. |
| `central_1hd9riw` | Central | Ambulancia en camino. |
| `central_mtrj24` | Central | Aquí Central. |
| `central_mls016` | Central | Atención a todas las patrullas. |
| `central_4een0u` | Central | Atención. |
| `central_5og6l6` | Central | Avería resuelta. |
| `central_2njm34` | Central | Avisad si aumenta. |
| `central_15gktqz` | Central | Avisamos al equipo médico. |
| `central_a9lnhp` | Central | Avisan de un resbalón. |
| `central_ggazpv` | Central | Aviso cancelado. |
| `central_1ug9bth` | Central | Aviso cerrado. |
| `central_p4t5e5` | Central | Baja el ritmo y vigílalo. |
| `central_b6cd5e` | Central | Bosque entre la pista y la variante. |
| `central_1kfoako` | Central | Bravo, aquí Central. |
| `central_1mldpl8` | Central | Buen trabajo, Alfa. |
| `central_894dtw` | Central | Buen trabajo. |
| `central_1rhhqjy` | Central | Buenos días a todos. |
| `central_1a7x71g` | Central | Caída a mucha velocidad en el rellano de abajo. |
| `central_1yqauog` | Central | Caída grave a mucha velocidad. |
| `central_tilo26` | Central | Charlie, aquí Central. |
| `central_q0a5n2` | Central | Coge la moto del garaje y engancha la camilla. |
| `central_19pqnqb` | Central | Coge las cuerdas del almacén: hay que bajarlas. |
| `central_8ni84w` | Central | Con esquís no podrías volver a subir. |
| `central_phvz12` | Central | Con posible lesión de cuello no conviene bajarlo por la pista. |
| `central_10hq0pt` | Central | Con una pierna inmovilizada, por carretera. |
| `central_1magv6t` | Central | Confirma disponibilidad. |
| `central_19klorr` | Central | El aviso es tuyo. |
| `central_nnsmuz` | Central | El aviso pendiente empeora. |
| `central_1mark0y` | Central | El aviso queda pendiente. |
| `central_1lgjhjx` | Central | El helicóptero despega ya. |
| `central_1doabkt` | Central | El helicóptero os espera en la base. |
| `central_1dv7m28` | Central | El helicóptero queda reservado para casos graves. |
| `central_akiz7o` | Central | El helicóptero sale hacia vosotros. |
| `central_nqsapz` | Central | Emergencia de prioridad máxima. |
| `central_1sjaxpn` | Central | Empieza por el tramo alto. |
| `central_11gspok` | Central | En quince minutos cerramos la telecabina al público. |
| `central_w87l9b` | Central | Entendido. |
| `central_4kyl9d` | Central | Entra la tormenta y falta un esquiador en la variante. |
| `central_1qb8w7a` | Central | Esquiador caído en la pista azul, tramo medio. |
| `central_1c6ln6f` | Central | Esquiador lesionado en la ladera oeste, lejos de la pista. |
| `central_1mv75f6` | Central | Esquiador lesionado en la pala del bosque, en la azul. |
| `central_1pi667v` | Central | Está consciente y acompañado, pero no puede bajar. |
| `central_1czjuzj` | Central | Falta el último barrido: bajar la azul entera y confirmar cada tramo. |
| `central_11c88h4` | Central | Fin de la alarma general. |
| `central_gpjkh` | Central | Gracias a todos. |
| `central_t6zczv` | Central | Gracias. |
| `central_fbvaud` | Central | Hay dos personas en una cabina del tramo alto. |
| `central_1vstui7` | Central | Hay una persona agotada, sentada en la nieve. |
| `central_12wwf1a` | Central | La avería la resuelve mantenimiento. |
| `central_srzhx6` | Central | La persona se ha levantado y sigue por su cuenta. |
| `central_rx5wsh` | Central | La telecabina abre al público a las nueve. |
| `central_1oudhqj` | Central | La telecabina se ha parado por una avería. |
| `central_g4pzpz` | Central | La telecabina sigue en marcha para el personal: vuelve a la base. |
| `central_ikm8q5` | Central | La telecabina vuelve a moverse. |
| `central_1g4oure` | Central | La visibilidad cae por momentos. |
| `central_r6fnil` | Central | Ladera oeste, bosque alto. |
| `central_i568k9` | Central | Ladera oeste, fuera de pista. |
| `central_revqf` | Central | Línea de la telecabina, tramo alto. |
| `central_zk2et9` | Central | Lleva la camilla. |
| `central_1i9huzd` | Central | Lleva localizador. |
| `central_6rrg8y` | Central | Lo cubre otro equipo. |
| `central_1wx2cg5` | Central | Lo dejamos libre para algo grave. |
| `central_11hg69m` | Central | Lo hace otro equipo. |
| `central_q6w1wu` | Central | Lo tienes en el almacén de la base. |
| `central_gznqwg` | Central | Marca la zona de aterrizaje con las cuatro balizas. |
| `central_1uwog9s` | Central | Mejor que lo espere una ambulancia abajo. |
| `central_1kp0q9i` | Central | Necesita radiografía en el hospital. |
| `central_10h00v6` | Central | Negativo: la camilla llega antes y el paciente lo permite. |
| `central_15tzmxu` | Central | Ninguna incidencia abierta. |
| `central_fqo4u6` | Central | No puede levantarse. |
| `central_1vpiw9r` | Central | No quedan equipos libres. |
| `central_1w1jkt1` | Central | No tiene golpes. |
| `central_1qfmxng` | Central | Nuevo aviso. |
| `central_ccqgh5` | Central | Os espera en el valle, junto al puesto médico. |
| `central_oaeof3` | Central | Parece leve. |
| `central_o7744a` | Central | Parte de mediodía: viento flojo en cotas altas, sin cambios en las pistas. |
| `central_1e4ggl7` | Central | Patrulla Alfa, aquí Central. |
| `central_1vkv1s8` | Central | Pide el helicóptero. |
| `central_1ose5l3` | Central | Pista azul pisada y abierta. |
| `central_1ms16nw` | Central | Pista azul, pala del bosque. |
| `central_1ld77sh` | Central | Pista azul, tramo alto. |
| `central_1i0npvz` | Central | Pista azul, tramo bajo. |
| `central_1uid6b9` | Central | Pista azul, tramo medio. |
| `central_1yz0fwc` | Central | Por tierra tardaríais demasiado. |
| `central_nzzhg8` | Central | Posible lesión de brazo. |
| `central_dwdch6` | Central | Posible lesión de espalda. |
| `central_uowv5l` | Central | Posible lesión de pierna. |
| `central_tx92dj` | Central | Primero equípate, Alfa. |
| `central_1wxp6qn` | Central | Prioridad alta. |
| `central_1xls1y9` | Central | Prioridad baja. |
| `central_1qswz22` | Central | Prioridad máxima. |
| `central_sr87sr` | Central | Prioridad media. |
| `central_1wuhdso` | Central | Prueba de radio. |
| `central_1fsfyco` | Central | Puede necesitar helicóptero. |
| `central_1elf4g4` | Central | Recibido, Alfa. |
| `central_js1ijk` | Central | Recibido, Bravo. |
| `central_8wamja` | Central | Recibido, Charlie. |
| `central_1sg6knb` | Central | Recibido, piloto. |
| `central_i7t8m` | Central | Recibido, pista despejada. |
| `central_1uwe0u1` | Central | Recibido, puesto médico. |
| `central_593osn` | Central | Recibido, remontes. |
| `central_163iu9o` | Central | Recibido. |
| `central_1ke2cc3` | Central | Rellano inferior de la pista. |
| `central_wh1adi` | Central | Repito. |
| `central_ayx7pw` | Central | Retomas el aviso donde lo dejaste. |
| `central_t15zes` | Central | Se queja del cuello. |
| `central_1bxarck` | Central | Sin cambios en las pistas. |
| `central_1ctsikq` | Central | Son las nueve. |
| `central_gffbow` | Central | Su compañero está con él, haciendo señas. |
| `central_17gmn5a` | Central | Te escucho. |
| `central_1l0hw19` | Central | Te guiará la señal del receptor: cuanto más fuerte, más cerca. |
| `central_13z1qlq` | Central | Telecabina abierta al público. |
| `central_tsl2t8` | Central | Telecabina cerrada al público, en marcha para el personal. |
| `central_11lai2s` | Central | Telecabina cerrada al público. |
| `central_1uswnj7` | Central | Tenemos a una persona perdida en el bosque, entre la pista y la variante. |
| `central_1rgbsqt` | Central | Tenemos incidencias abiertas. |
| `central_hdotqb` | Central | Tenemos un choque entre dos esquiadores. |
| `central_280z9y` | Central | Tenemos una caída en pista. |
| `central_136ocdh` | Central | Termina la jornada cuando quieras. |
| `central_zvceqf` | Central | Tu taquilla es la cuatro, la roja. |
| `central_uuan9l` | Central | Un esquiador ha chocado contra una baliza. |
| `central_sg36ti` | Central | Valóralo y nos dices qué transporte necesitas. |
| `central_ormgm` | Central | Valóralo y nos dices. |
| `central_1j9tna6` | Central | Variante del bosque abierta, con hielo en las palas. |
| `central_1g3upah` | Central | Variante del bosque. |
| `central_18irzaz` | Central | Ve despacio y fíate del receptor. |
| `central_yvmmxo` | Central | Ventisca en cotas altas. |
| `charlie_1mxr5lq` | Charlie | Bajamos al puesto médico. |
| `charlie_16jies7` | Charlie | Charlie en el punto. |
| `charlie_1c66roc` | Charlie | Charlie queda disponible. |
| `charlie_1n9bfed` | Charlie | Charlie sale hacia el punto. |
| `charlie_22vd8w` | Charlie | Dolor de cuello. |
| `charlie_1knymv7` | Charlie | Empezamos la valoración. |
| `charlie_gx1j0` | Charlie | Equipo Charlie preparado. |
| `charlie_lnpt41` | Charlie | Es una contusión. |
| `charlie_tovo1m` | Charlie | Inmovilizamos. |
| `charlie_1k9vonr` | Charlie | Lo abrigamos. |
| `charlie_lzibdx` | Charlie | Lo inmovilizamos. |
| `charlie_1vizukd` | Charlie | Motores en marcha. |
| `charlie_1lobr5t` | Charlie | Necesitamos el helicóptero en el punto. |
| `charlie_zdfibk` | Charlie | Paciente a bordo del helicóptero. |
| `charlie_1ku42s1` | Charlie | Paciente en la camilla. |
| `charlie_1du0nsf` | Charlie | Paciente entregado. |
| `charlie_1c66kd9` | Charlie | Posible fractura de pierna. |
| `charlie_jw0slb` | Charlie | Principio de hipotermia. |
| `charlie_1o99u05` | Charlie | Recibido, Central. |
| `charlie_1nm3m3e` | Charlie | Vendamos. |
| `companero_1f5z2ei` | Compañero | Está ahí. |
| `companero_1xmdq14` | Compañero | Menos mal que has llegado. |
| `equipo-medico_dwh962` | Equipo médico | Buen vuelo. |
| `equipo-medico_a2yjfj` | Equipo médico | Lo tenemos. |
| `mecanico_rifwuj` | Mecánico | Con la camilla enganchada frena bastante peor. |
| `mecanico_b2dsuz` | Mecánico | La moto está a punto. |
| `mecanico_gadus` | Mecánico | Si te quedas sin nieve pisada, no sueltes el gas. |
| `megafonia_swhb2r` | Megafonía | Emergencia en pista. |
| `megafonia_1hhw540` | Megafonía | Equipos de rescate, a los vehículos. |
| `operadora_7t1fxj` | Operadora | El plano está en la pared. |
| `operadora_1991dhy` | Operadora | Frena antes de las palas. |
| `operadora_1lr8tj3` | Operadora | Hoy hay placas de hielo en la azul. |
| `operadora_11n65pq` | Operadora | Los avisos entran por esta emisora. |
| `pasajera_1su303w` | Pasajera | ¡Estamos aquí arriba! |
| `pasajera_1se05rn` | Pasajera | Ahora mi padre, por favor. |
| `pasajera_t6zczv` | Pasajera | Gracias. |
| `pasajera_f45v6d` | Pasajera | No estamos heridos, pero hace mucho frío. |
| `pasajera_fdnz7n` | Pasajera | Por fin. |
| `pasajera_7cy6qm` | Pasajera | Somos dos. |
| `pasajera_40xy0b` | Pasajera | Tierra firme. |
| `pasajero_1se05rn` | Pasajero | Ahora mi padre, por favor. |
| `pasajero_t6zczv` | Pasajero | Gracias. |
| `pasajero_fdnz7n` | Pasajero | Por fin. |
| `pasajero_40xy0b` | Pasajero | Tierra firme. |
| `piloto_1f1pv4k` | Piloto | ¿Dónde te dejo de camino? |
| `piloto_3thkrc` | Piloto | Arrancamos. |
| `piloto_16429of` | Piloto | Busca el llano que te marco y mantente apartado. |
| `piloto_s9m4t2` | Piloto | Despegamos hacia el hospital. |
| `piloto_1ayi9fr` | Piloto | En tierra. |
| `piloto_cwtr5q` | Piloto | Hecho. |
| `piloto_3ckbpa` | Piloto | Helicóptero revisado y disponible. |
| `piloto_bvc88w` | Piloto | La tripulación baja con la camilla. |
| `piloto_1c5ycdj` | Piloto | Llevo material de sobra a bordo. |
| `piloto_ukfpf3` | Piloto | Os espero con el rotor en marcha: salid agachados. |
| `piloto_1x3qvhv` | Piloto | Paciente a bordo. |
| `piloto_1sgkdhy` | Piloto | Posados. |
| `piloto_11r564c` | Piloto | Puertas cerradas. |
| `piloto_163iu9o` | Piloto | Recibido. |
| `piloto_15mdimy` | Piloto | Te dejo y sigo hacia el hospital. |
| `piloto_afil51` | Piloto | Te recojo ahí mismo. |
| `piloto_1p67v4p` | Piloto | Viento flojo en la base. |
| `piloto_fg50d3` | Piloto | Volvemos a la base. |
| `puesto-medico_79474` | Puesto médico | Puesto médico a Central. |
| `puesto-medico_e3qbrd` | Puesto médico | Todo en calma por aquí. |
| `remontes_gek5tq` | Remontes | Poca cola en la estación del valle. |
| `remontes_16lzrys` | Remontes | Remontes a Central. |
| `remontes_y3gi3c` | Remontes | Se está levantando algo de viento en la línea. |
| `remontes_eaw7lb` | Remontes | Telecabina funcionando sin incidencias. |
| `remontes_1nwaw86` | Remontes | Vemos a alguien caído en la pista. |
| `sanitario_1dlqaon` | Sanitario | Hola. |
| `sanitario_10tapwo` | Sanitario | Lo pasamos a nuestra camilla y lo vemos dentro. |
| `tu_mpxvga` | Tú | Alfa recibido. |
| `tu_1p9k68q` | Tú | Central, ¿cómo va la estación? |
| `tu_8ye9o4` | Tú | Central, ¿puede venir el helicóptero? |
| `tu_1yf1t7b` | Tú | Central, ahora no puedo. |
| `tu_kugaab` | Tú | Central, Alfa acude al aviso. |
| `tu_fdarwz` | Tú | Central, Alfa disponible. |
| `tu_1h7q4e3` | Tú | Central, necesito una ambulancia en el valle, junto al puesto médico. |
| `tu_fb70kf` | Tú | Central, necesito una camilla en el punto. |
| `tu_wfks84` | Tú | Central, no puedo seguir con este aviso. |
| `tu_hyh2bb` | Tú | Central, que salga Bravo. |
| `tu_1nopk6d` | Tú | Central, que salga Charlie. |
| `tu_1qp9ret` | Tú | Central, repite la situación. |
| `tu_14jxmsb` | Tú | Central, voy justo de material. |
| `tu_12q39lx` | Tú | Déjame en el valle |
| `tu_7uq59c` | Tú | Déjame en la base |
| `tu_c4wfgf` | Tú | Déjame en la pista, tramo alto |
| `tu_nad50g` | Tú | El paciente empeora. |
| `tu_1fayb07` | Tú | Entregado sin novedad. |
| `tu_pt9uc0` | Tú | Ha sufrido en el traslado |
| `tu_1r2vf4f` | Tú | Lo bajo yo hasta el puesto médico |
| `tu_1h8fqvm` | Tú | Necesito el helicóptero en el punto |
| `tu_1b6j58c` | Tú | Necesito una ambulancia en el valle |
| `tu_1ao8m5w` | Tú | Paciente consciente y estable. |
| `tu_abc5c4` | Tú | Paciente consciente, molesto por el traslado. |
| `tu_1xulr7r` | Tú | Paciente entregado, consciente y estable |
| `tu_1du0nsf` | Tú | Paciente entregado. |
| `tu_vo3eir` | Tú | Que lo haga otra patrulla |
| `tu_16gahj7` | Tú | Recibido, hago el barrido |
| `tu_vf10j1` | Tú | Sigo de patrulla |
| `tu_gcjcrl` | Tú | Vamos para allá. |
