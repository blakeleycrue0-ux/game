# Estadísticas propias

Sin servicios externos. Cada navegador tiene un número al azar; no se envían nombre, correo ni dirección IP.

- Qué se mide: visitas, carga, registro, inicio de sesión, entrada al juego, misiones, guardados, tiempo de juego y vueltas otro día.
- Dónde se ve: `/panel`, con una clave que solo está en la variable `ALPINE_PANEL` de Netlify.
- Datos reales: producción necesita `ALPINE_DATOS=uso`. Sin esa variable, todo se escribe en almacenes de prueba.
- Se apagan en Ajustes; al hacerlo se borra el número del navegador.
- Los datos se borran a los 13 meses.

Pruebas: `node scripts/datos.mjs` (servidor y panel) y `node scripts/inicio.mjs` (navegador).
