# Algoritmo Radar Sonoro v8

## Diagnóstico v6
La v6 clasificaba con catálogos manuales por artista/escena EDM, reforzaba
género con tags del artista, sumaba +55 a canciones del mismo artista,
permitía hasta 4+ del artista base y usaba clave Last.fm incrustada +
Tailwind CDN. Por eso un DJ electrónico arrastraba todo a big room/festival
aunque la canción buscada fuera latina.

## Perfil de la canción base
1. Match exacto en ReccoBeats por título base + artista principal + duración.
2. Audio-features del track: tempo, energía, baile, valencia/mood, acústica,
   speechiness, instrumental, tonalidad/modo.
3. Clasificación de escena por distancia al centroide sonoro de cada escena
   + ajuste de tempo (con medio/doble tiempo) + género **del track** (iTunes)
   + señales del título/álbum. El nombre del artista NO clasifica.
4. Confianza alta/media/baja según margen y disponibilidad de features.

## Candidatos (varias semillas, no una búsqueda por artista)
Recomendación ReccoBeats desde el track, consultas iTunes de la escena,
escenas vecinas, colaboradores del track y refuerzo Deezer JSONP.
Dedupe por título base + artista principal; fuera la propia canción.

## Puntuación explicable (0-100)
Distancia de audio-features, cercanía de BPM, misma escena/vecina, mismo
género de catálogo, época cercana, tonalidad, popularidad según control de
descubrimiento y penalización a remixes/live/karaoke. Mismo artista: +2
solo desempate. Cada tarjeta lista sus razones.

## Diversidad MMR
Re-ranking maximal-marginal-relevance: máximo 2 por artista, nunca dos
seguidas del mismo, penaliza clones sonoros y misma escena repetida.
Similitud estricta/equilibrada/explorar cambia lambda y piso de %.

## Ejemplo verificado en vivo
Dos canciones del mismo artista en mundos distintos (moombahton/latino vs trap/bass, 0 big room) confirmaron que clasifica la canción, no el artista.
