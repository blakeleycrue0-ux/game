# Rendimiento · 31 de diciembre de 2026

Medido con `node scripts/medidas.mjs carga <alta|media|baja>` dentro del juego. Este entorno dibuja por software, así que **no hay fotogramas por segundo reales**: solo carga de la escena. Los fotogramas se miden en cada aparato con `?fps`.

## Triángulos por fotograma

| Calidad | Base | Pista | Bosque | Helicóptero cerca | En vuelo | Posándose |
|---|---|---|---|---|---|---|
| Alta | 747k | 2302k | 2294k | 990k | 1267k | 2266k |
| Media | 614k | 1606k | 1561k | 830k | 1061k | 1388k |
| Baja | 552k | 1239k | 1362k | 718k | 837k | 820k |
| Alta, versión anterior (v0.6) | 762k | 2220k | 2265k | 1024k | 1248k | 2278k |
| Media, versión anterior (v0.6) | 629k | 1583k | 1553k | 821k | 1055k | 1398k |

## Llamadas de dibujo

| Calidad | Base | Pista | Bosque | Helicóptero cerca | En vuelo | Posándose |
|---|---|---|---|---|---|---|
| Alta | 133 | 408 | 430 | 98 | 369 | 184 |
| Media | 131 | 401 | 425 | 92 | 365 | 182 |
| Baja | 125 | 391 | 424 | 88 | 362 | 173 |

## Regresión encontrada y corregida

Los asientos y cestas nuevos de las cabinas se dibujaban en toda la línea: unos 150.000 triángulos más en cada fotograma. Ahora solo se dibujan a menos de 48 m. La pista en calidad alta queda un 4 % por encima de la versión anterior.
