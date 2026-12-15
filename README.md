# Radar Sonoro — App By MikeWzk (v10)

Descubre canciones (poco conocidas, conocidas o mainstream) desde una
**canción base**, dentro de su género/mundo y según el sonido de esa
grabación, no el género típico del artista. En «muy parecidas» nunca
recomienda otro género: si faltan afines, devuelve menos resultados.

## Uso
Abre `index.html` (o el preview autocontenido `radar-sonoro-v10.html`), escribe y van
saliendo canciones (sugerencias en vivo, como la v6); toca la versión exacta y ajusta similitud, energía, mood
y descubrimiento. Preview, favoritas, historial, copiar/compartir lista y
enlaces de búsqueda a Spotify/YouTube incluidos.

## Fuentes de datos (sin claves secretas)
- **ReccoBeats**: audio-features reales (tempo, energía, baile, valencia,
  acústica, speechiness, instrumental, tonalidad) y recomendación semilla.
  Verificado 2026-12-15: responde 200 y refleja CORS.
- **Buscador en carrera paralela (v10)**: Deezer JSONP con el transporte
  exacto de la v6 (`output=jsonp&callback=__radarJsonp_...`, script en body)
  + iTunes JSONP (`callback` sin `output`: iTunes rechaza `output` con 400,
  verificado; la pata iTunes de la v6 nunca respondió y quien traía las
  canciones era Deezer) + ReccoBeats por fetch (refleja CORS con Origin
  nulo, verificado). Gana el primer transporte con canciones; si todos
  fallan, la UI muestra código corto por transporte (DZ/IT/RC).
  La v8 buscaba en serie y en el visor real caía a "revisa tu conexión".
- No se usa Last.fm/Spotify: requieren clave y la v6 traía una incrustada.
- MusicBrainz devolvió 503 en pruebas; no es dependencia.

## Limitaciones honestas
El % es similitud estimada con esos datos, no cifra oficial de Spotify.
Si una grabación no tiene audio-features, se infiere por género del track y
título/álbum, con confianza baja y % topado. Ver `docs/ALGORITMO.md`.
