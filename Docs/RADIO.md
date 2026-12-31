# Radio: cómo funciona y cómo añadir voces

**Hoy no hay ninguna voz grabada.** Cada mensaje es texto en el panel de la radio, con sonidos generados por código: apertura del canal, siseo y crujidos muy bajos, y pitido de fin. El personal de montaña suena con más interferencia que Central.

## Añadir una voz

1. Graba la frase y guárdala con el nombre de la tabla, en `mp3`, `m4a`, `ogg` o `wav`. Por ejemplo, `central_….mp3`.
2. Deja el archivo en `src/assets/voces/`.
3. Ejecuta `npm run build`.

El juego la reproduce con filtro de radio mientras el texto sigue en pantalla. Si falta el archivo de una frase, esa frase se queda en texto.

Notas:

- El nombre sale de quién habla y del texto. Si cambias el texto, cambia el nombre: vuelve a ejecutar `node scripts/voces.mjs`.
- Las frases con datos variables (hora, distancia, nombre de la misión) no están en la tabla. Para saber su nombre, abre el juego con `?dev` y escribe en la consola `game.voiceId('Central', 'texto exacto')`.
- Usa solo grabaciones tuyas o con licencia compatible, y anótalas en `Docs/RECURSOS.md`.

## Frases fijas

<!-- frases -->

| Archivo | Quién | Frase |
|---|---|---|
| `accidentado_1pleu8j` | Accidentado | ¡Aquí! ¡Estoy aquí! |
| `ambulancia_pxdu4h` | Ambulancia | Ambulancia en el punto de recogida. Preparamos la camilla. |
| `ambulancia_1f96nqs` | Ambulancia | Paciente a bordo. Salimos hacia el hospital. |
| `central_5c44mu` | Central | Primero equípate, patrulla. Tu taquilla es la 4, la roja. |
| `central_q6w1wu` | Central | Lo tienes en el almacén de la base. |
| `central_1io4qvm` | Central | Negativo: la camilla llega antes y el paciente lo permite. Lo dejamos libre para algo grave. |
| `central_158k138` | Central | Recibido. Lo cubre patrulla dos. Sigue atento a la radio. |
| `central_dvhfy7` | Central | Entendido. Te aviso con el próximo. |
| `central_1f979i4` | Central | Recibido. Ambulancia en camino al punto de recogida del valle. |
| `central_1xv259r` | Central | Recibido. El helicóptero despega ya. Marca la zona de aterrizaje con las cuatro balizas. |
| `central_1ydwtws` | Central | Patrulla, ¿cómo está el paciente y qué transporte necesitas? |
| `central_q5fqtr` | Central | Recibido. Ambulancia en camino. Os espera en el valle, junto al puesto médico. |
| `central_wesl50` | Central | Patrulla, dame el parte final. |
| `central_1fdcnu` | Central | Avería resuelta. La telecabina vuelve a moverse. Buen trabajo, patrulla. |
| `central_1e51zfs` | Central | Telecabina cerrada al público. Falta el último barrido: bajar la azul entera y confirmar cada tramo. ¿Lo haces tú? |
| `central_lbqfvv` | Central | Recibido. Lo hace patrulla dos. Termina la jornada cuando quieras. |
| `central_cc50wf` | Central | Gracias. Empieza por el tramo alto. |
| `central_61x3oq` | Central | Recibido, pista despejada. La telecabina sigue en marcha para el personal: vuelve a la base. |
| `central_1cq2ppm` | Central | Patrulla, aquí Central. Esquiador caído en la pista azul, tramo medio. |
| `central_1azk5uf` | Central | No puede levantarse. Su compañero está con él, haciendo señas. Lleva la camilla. |
| `central_abx1ie` | Central | Patrulla, aquí Central. Esquiador lesionado en la pala del bosque, en la azul. |
| `central_1fcjw6y` | Central | Está consciente y acompañado, pero no puede bajar. Valóralo y nos dices qué transporte necesitas. |
| `central_1q2redz` | Central | Patrulla, aquí Central. Tenemos a una persona perdida en el bosque, entre la pista y la variante. |
| `central_1lrmk2n` | Central | Lleva localizador. Te guiará la señal del receptor: cuanto más fuerte, más cerca. |
| `central_evnt7g` | Central | Patrulla, aquí Central. Accidente en la ladera oeste, lejos de la pista. |
| `central_1b4rct9` | Central | Con esquís no podrías volver a subir. Coge la moto del garaje y engancha la camilla. |
| `central_1tkp03s` | Central | Patrulla, aquí Central. Caída a mucha velocidad en el rellano de abajo. |
| `central_1aymqzf` | Central | Puede necesitar helicóptero. Valóralo y nos dices. |
| `central_1nm3vad` | Central | Patrulla, aquí Central. Entra la tormenta y falta un esquiador en la variante. |
| `central_1i7s8mo` | Central | La visibilidad cae por momentos. Ve despacio y fíate del receptor. |
| `central_7fdosv` | Central | Patrulla, aquí Central. La telecabina se ha parado por una avería. |
| `central_ptjl5p` | Central | Hay dos personas en una cabina del tramo alto. Coge las cuerdas del almacén: hay que bajarlas. |
| `central_zr2k5n` | Central | Patrulla, aquí Central. Esquiador lesionado en la ladera oeste, lejos de la pista. |
| `central_11oxhk2` | Central | Por tierra tardaríais demasiado. El helicóptero os espera en la base. |
| `companero_1nof3fn` | Compañero | Menos mal que has llegado. Está ahí. |
| `equipo-medico_1visaiq` | Equipo médico | Lo tenemos. Buen vuelo. |
| `pasajera_9mpj24` | Pasajera | ¡Aquí arriba! Somos dos. Estamos bien, pero hace mucho frío. |
| `patrulla-dos_yurbf3` | Patrulla dos | Te he dejado una bolsa completa en la próxima camilla. |
| `patrulla-dos_1lcr26l` | Patrulla dos | Te dejo material en el punto. |
| `patrulla-dos_vqetb1` | Patrulla dos | Dejo cuerdas y arneses debajo de la cabina. |
| `piloto_o1cr6o` | Piloto | En tierra. La tripulación baja con la camilla. |
| `piloto_1snq4iq` | Piloto | Paciente a bordo. Despegamos hacia el hospital. |
| `piloto_1c5ycdj` | Piloto | Llevo material de sobra a bordo. |
| `piloto_rhhxcm` | Piloto | Recibido. Te recojo ahí mismo. Busca el llano que te marco y mantente apartado. |
| `piloto_ht5p7h` | Piloto | Puertas cerradas. Arrancamos. |
| `piloto_7tn8k8` | Piloto | Posados. Os espero con el rotor en marcha: salid agachados. |
| `piloto_16uidag` | Piloto | Paciente a bordo. ¿Dónde te dejo de camino? |
| `piloto_fg50d3` | Piloto | Volvemos a la base. |
| `piloto_u04q71` | Piloto | Hecho. Te dejo y sigo hacia el hospital. |
| `sanitario_1qbo2go` | Sanitario | Hola. Lo pasamos a nuestra camilla y lo vemos dentro. |
| `tu_og4g1b` | Tú | Central, estoy disponible. |
| `tu_1p9k68q` | Tú | Central, ¿cómo va la estación? |
| `tu_14jxmsb` | Tú | Central, voy justo de material. |
| `tu_1qp9ret` | Tú | Central, repite la situación. |
| `tu_fb70kf` | Tú | Central, necesito una camilla en el punto. |
| `tu_8ye9o4` | Tú | Central, ¿puede venir el helicóptero? |
| `tu_wfks84` | Tú | Central, no puedo seguir con este aviso. |
| `tu_hrfg7n` | Tú | Recibido, Central. Voy para allá. |
| `tu_r1nx4s` | Tú | Central, ahora no puedo. Que vaya otra patrulla. |
| `tu_1h7q4e3` | Tú | Central, necesito una ambulancia en el valle, junto al puesto médico. |
