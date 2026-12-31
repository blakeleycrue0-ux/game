# Fase 1 · Evidencias

Todo sale del juego compilado. No hay imágenes conceptuales, ni animaciones hechas fuera, ni sonido añadido después.

## Vídeos con sonido

| Archivo | Qué se ve y se oye |
|---|---|
| `alarma_general.mp4` | Emergencia de prioridad máxima: sirena, girofaros, megafonía, los equipos dejan la base y montan. Se asigna a Bravo |
| `dos_emergencias.mp4` | Bravo atiende una caída mientras entra otro aviso. Se manda a Charlie y se consultan las dos incidencias |
| `bravo_atiende.mp4` | Bravo llega, valora, inmoviliza y sube al herido a la camilla |
| `radio_y_sirena.mp3` | El sonido del primer vídeo, suelto |

**Cómo se grabaron.** Este contenedor no tiene tarjeta gráfica y no llega a tiempo real, así que se grabó fotograma a fotograma (12 por segundo) con el motor de audio del propio juego escribiendo a la vez en un archivo. Imagen y sonido son de la misma partida. Las respuestas son pulsaciones reales de teclado y ratón. El guion coloca al jugador y provoca el aviso; el resto lo hace el juego. **La fluidez del vídeo no representa los fotogramas por segundo del juego.** Después de grabarlos solo cambiaron la disposición en móvil y un fallo táctil del menú.

## Capturas

- `antes_*`: v0.8. `despues_*`: v0.9. `movil_*`: tamaño de iPhone simulado, no un iPhone real.

Para repetirlas: `node scripts/evidencia.mjs alarma --dir=shots`, y `a_alarma`, `a_dos` o `a_equipo` para los vídeos.
