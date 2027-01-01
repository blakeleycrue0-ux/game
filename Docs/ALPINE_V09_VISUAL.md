# ALPINE v0.9 · Realismo visual avanzado

Pedido el 1 de enero de 2027. Empieza al terminar `Docs/ALPINE_V09_MUNDO.md`.

El encargo menciona Babylon.js. ALPINE usa Three.js y no se cambia de motor: cada técnica se hará con su equivalente en Three.js.

| Bloque | Estado |
|---|---|
| Inspección y capturas de referencia (misma cámara, hora y condiciones) | PENDIENTE |
| 1. Modelos de calidad con licencia libre | PENDIENTE |
| 2. Materiales PBR y roughness | PENDIENTE |
| 3. Oclusión ambiental, comparada con y sin | PENDIENTE |
| 4. Cielo e iluminación ambiental según la hora | PENDIENTE |
| 5. Sombras suaves | PENDIENTE |
| 6. Reflejos en superficies elegidas | PENDIENTE |
| 7. Partículas: nieve, rotor, vaho, moto | PENDIENTE |
| 8. Piel y nieve translúcidas, solo si se nota | PENDIENTE |
| 9. Luz volumétrica | EN DESARROLLO: rayos de sol entre árboles y cabinas, comprobados en capturas (solo perfil alto). Falta la noche |
| 10. Desenfoque de movimiento, opcional | PENDIENTE |
| 11. Color y tonemapping | PENDIENTE |
| 12. Pacientes, mantas, uniformes y animaciones | PENDIENTE |
| 13. Interior de la ambulancia | PENDIENTE |
| 14. Interiores generales | PENDIENTE |
| 15. Perfiles bajo, medio y alto | PENDIENTE |
| 16. Doce comparaciones antes y después, más nueve por técnica | EN DESARROLLO: dos hechas, las de los rayos |
| 17. Rendimiento medido antes y después de cada mejora | PENDIENTE |

## 9 · Rayos de sol

El cielo que rodea al sol se arrastra hacia la cámara y los árboles, las cabinas y los edificios lo tapan. Se calcula a un cuarto de la resolución y solo cuando el sol está cerca del encuadre, fuera de la base y sin ventisca. Solo está en el perfil alto.

- **Comparar:** añade `?noglow` a la dirección para verlo sin el efecto. Capturas de la misma cámara y hora en `Docs/Capturas/v0.9/Mundo/10_rayos_de_sol/`. Se repiten con `node scripts/evidencia.mjs brillo`.
- **Linterna frontal:** el haz se apaga poco a poco hacia el borde en todos los perfiles.
- **Probado y descartado:** un resplandor nocturno en los focos. Flojo no se notaba y fuerte quemaba la nieve y borraba al personaje.
- **Sin medir:** el coste en fotogramas por segundo en un equipo real.
