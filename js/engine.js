/* Radar Sonoro v10 — motor de recomendación centrado en la CANCIÓN.
   Fuentes sin clave: iTunes Search vía JSONP (catálogo, género por track,
   portada, preview; JSONP porque iTunes NO manda CORS y fetch muere en el
   visor sandboxed con origen nulo — así lo hacía la v6 de Miguel),
   ReccoBeats vía fetch (audio-features + recomendación; refleja Origin) y
   Deezer JSONP como refuerzo opcional.
   El artista NUNCA define el género: solo es desempate débil. */
(function (root) {
  'use strict';
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' y ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function baseTitle(t) {
    return norm(String(t || '').replace(/\((feat|ft|with)[^)]*\)/gi, ' ')
      .replace(/\[[^\]]*\]/g, ' ').replace(/\b(feat|ft)\b.*$/i, ' ')
      .replace(/\b(remastered|remaster|original mix|radio edit|extended mix|extended version|mix cut|single version)\b/gi, ' '));
  }
  function splitArtists(a) {
    /* No partir "W&W" ni nombres con & corto: solo separadores reales. */
    var out = [];
    String(a || '').split(/\s*,\s*|\s+feat\.?\s+|\s+ft\.?\s+|\s+x\s+/i).forEach(function (part) {
      var bits = part.split(/\s*&\s*/);
      var use = (bits.length > 1 && bits.every(function (b) { return b.trim().length > 2; })) ? bits : [part];
      use.forEach(function (b) { if (b.trim()) out.push(b.trim()); });
    });
    return out;
  }
  function mainArtist(a) { return norm(splitArtists(a)[0] || a); }
  function trackKey(t) { return baseTitle(t.title) + '|' + mainArtist(t.artist); }
  function isVersion(t) {
    return /\b(remix|live|en vivo|acoustic|acustic|sped up|slowed|karaoke|instrumental version|cover|tribute|lullaby|8d|reverb)\b/i.test(t.title || '');
  }

  /* Escenas: centroide sonoro + tempo típico + consultas de catálogo.
     Las consultas son de ESCENA (no del artista base) para traer variedad. */
  var SCENES = {
    reggaeton: { label: 'Reggaetón / dembow', tempo: [82, 102], f: { energy: .72, danceability: .78, valence: .55, acousticness: .12, speechiness: .12, instrumentalness: .02 },
      genres: ['urbano latino', 'reggaeton', 'latino'], words: ['perreo', 'dembow', 'reggaeton', 'sandungueo', 'bellakeo'],
      queries: ['reggaeton dembow', 'perreo reggaeton', 'urbano latino reggaeton', 'dembow dominicano'],
      neighbors: ['moombahton', 'latin_pop', 'trap_latino'] },
    moombahton: { label: 'Moombahton / latino electrónico', tempo: [104, 116], f: { energy: .78, danceability: .76, valence: .6, acousticness: .08, speechiness: .08, instrumentalness: .05 },
      genres: ['dance', 'electronica', 'urbano latino'], words: ['moombahton', 'baila conmigo'],
      queries: ['dillon francis moombahton', 'major lazer moombahton', 'diplo moombahton latin', 'moombahton latin edm'],
      neighbors: ['reggaeton', 'latin_pop', 'house'] },
    trap: { label: 'Trap / bass electrónico', tempo: [68, 78, 98, 112, 136, 156], f: { energy: .84, danceability: .64, valence: .36, acousticness: .03, speechiness: .07, instrumentalness: .16 },
      genres: ['dance', 'electronica', 'hip hop'], words: ['trap', 'twerk', 'bass'],
      queries: ['rl grime trap', 'flosstradamus trap', 'yellow claw trap', 'trap edm festival'],
      neighbors: ['dubstep', 'hardstyle', 'trap_latino'] },
    dubstep: { label: 'Dubstep / melodic bass', tempo: [138, 152], f: { energy: .9, danceability: .54, valence: .34, acousticness: .04, speechiness: .05, instrumentalness: .3 },
      genres: ['dance', 'electronica'], words: ['dubstep', 'riddim', 'melodic bass'],
      queries: ['dubstep melodic bass', 'illenium melodic dubstep', 'excision dubstep', 'riddim dubstep'],
      neighbors: ['trap', 'hardstyle'] },
    hardstyle: { label: 'Hardstyle / hard dance', tempo: [148, 162], f: { energy: .96, danceability: .52, valence: .32, acousticness: .02, speechiness: .05, instrumentalness: .34 },
      genres: ['dance', 'electronica'], words: ['hardstyle', 'hard dance', 'rawstyle'],
      queries: ['hardstyle', 'headhunterz hardstyle', 'hard dance festival', 'rawstyle hardstyle'],
      neighbors: ['dubstep', 'big_room', 'trap'] },
    big_room: { label: 'Big room / festival house', tempo: [124, 134], f: { energy: .9, danceability: .64, valence: .42, acousticness: .03, speechiness: .05, instrumentalness: .42 },
      genres: ['dance', 'electronica'], words: ['big room', 'mainstage', 'festival'],
      queries: ['big room festival house', 'blasterjaxx hardwell big room', 'dimitri vegas like mike festival', 'w&w dvbbs big room'],
      neighbors: ['progressive_house', 'hardstyle', 'house'] },
    progressive_house: { label: 'Progressive / melodic house', tempo: [122, 130], f: { energy: .78, danceability: .66, valence: .58, acousticness: .08, speechiness: .05, instrumentalness: .2 },
      genres: ['dance', 'electronica'], words: ['progressive house', 'melodic house'],
      queries: ['progressive house festival', 'melodic house edm', 'dubvision progressive house', 'martin garrix progressive'],
      neighbors: ['big_room', 'house', 'pop_dance'] },
    house: { label: 'House / deep / tech house', tempo: [118, 128], f: { energy: .84, danceability: .76, valence: .52, acousticness: .08, speechiness: .06, instrumentalness: .36 },
      genres: ['dance', 'electronica', 'house'], words: ['house', 'tech house', 'deep house'],
      queries: ['fisher tech house', 'meduza house', 'dom dolla house', 'deep house dance'],
      neighbors: ['progressive_house', 'moombahton', 'pop_dance'] },
    phonk: { label: 'Phonk / drift', tempo: [120, 158], f: { energy: .86, danceability: .73, valence: .34, acousticness: .04, speechiness: .13, instrumentalness: .28 },
      genres: ['dance', 'hip hop'], words: ['phonk', 'drift'],
      queries: ['kordhell phonk', 'dvrst phonk drift', 'phonk house drift', 'memphis phonk'],
      neighbors: ['trap', 'trap_latino'] },
    trap_latino: { label: 'Trap latino / urbano oscuro', tempo: [65, 80, 130, 160], f: { energy: .68, danceability: .72, valence: .3, acousticness: .1, speechiness: .18, instrumentalness: .02 },
      genres: ['urbano latino', 'hip hop', 'trap'], words: ['trap latino', 'maleanteo'],
      queries: ['trap latino', 'urbano trap latino', 'anuel trap', 'eladio carrion trap'],
      neighbors: ['reggaeton', 'trap', 'rap'] },
    rap: { label: 'Hip-hop / rap', tempo: [80, 100], f: { energy: .68, danceability: .74, valence: .45, acousticness: .12, speechiness: .22, instrumentalness: .02 },
      genres: ['hip hop', 'rap'], words: ['rap', 'hip hop'],
      queries: ['hip hop rap', 'rap en espanol', 'boom bap rap', 'rap mexicano'],
      neighbors: ['trap_latino', 'rnb', 'reggaeton'] },
    latin_pop: { label: 'Pop latino / urbano pop', tempo: [88, 112], f: { energy: .7, danceability: .74, valence: .66, acousticness: .18, speechiness: .08, instrumentalness: .01 },
      genres: ['pop latino', 'pop en espanol', 'latino', 'urbano latino'], words: ['pop latino'],
      queries: ['pop latino', 'urbano pop latino', 'pop en espanol bailable', 'latin pop hits'],
      neighbors: ['reggaeton', 'pop_dance', 'moombahton'] },
    pop_dance: { label: 'Pop / dance pop', tempo: [100, 128], f: { energy: .74, danceability: .7, valence: .6, acousticness: .1, speechiness: .06, instrumentalness: .01 },
      genres: ['pop', 'dance', 'r&b'], words: ['dance pop', 'synthpop'],
      queries: ['dance pop hits', 'synthpop pop', 'pop bailable', 'electropop'],
      neighbors: ['latin_pop', 'progressive_house', 'rnb'] },
    rnb: { label: 'R&B / soul', tempo: [75, 105], f: { energy: .58, danceability: .68, valence: .5, acousticness: .2, speechiness: .09, instrumentalness: .01 },
      genres: ['r&b', 'soul'], words: ['r&b', 'soul'],
      queries: ['r&b soul', 'rnb en espanol', 'soul moderno', 'r&b lento'],
      neighbors: ['pop_dance', 'rap', 'balada'] },
    balada: { label: 'Balada / acústica romántica', tempo: [65, 95], f: { energy: .42, danceability: .5, valence: .42, acousticness: .55, speechiness: .05, instrumentalness: .01 },
      genres: ['balada', 'pop en espanol', 'cantautor', 'romantica'], words: ['balada', 'acustico', 'romantica'],
      queries: ['balada romantica en espanol', 'balada pop acustica', 'cantautor balada', 'romanticas en espanol'],
      neighbors: ['latin_pop', 'rock', 'rnb'] },
    rock: { label: 'Rock / alternativo', tempo: [95, 145], f: { energy: .78, danceability: .55, valence: .5, acousticness: .25, speechiness: .05, instrumentalness: .03 },
      genres: ['rock', 'alternativa', 'indie'], words: ['rock', 'alternativo'],
      queries: ['rock en espanol', 'rock alternativo', 'indie rock', 'rock clasico'],
      neighbors: ['metal', 'balada', 'pop_dance'] },
    metal: { label: 'Metal / pesado', tempo: [110, 170], f: { energy: .95, danceability: .45, valence: .3, acousticness: .05, speechiness: .07, instrumentalness: .08 },
      genres: ['metal', 'hard rock', 'rock'], words: ['metal', 'metalcore'],
      queries: ['heavy metal', 'metalcore', 'nu metal', 'metal en espanol'],
      neighbors: ['rock', 'dubstep'] },
    regional: { label: 'Regional mexicano / corridos', tempo: [95, 160], f: { energy: .72, danceability: .66, valence: .68, acousticness: .45, speechiness: .06, instrumentalness: .01 },
      genres: ['musica mexicana', 'regional', 'corridos', 'banda', 'norteno'], words: ['corrido', 'banda', 'norteno', 'regional'],
      queries: ['corridos tumbados', 'regional mexicano', 'corridos belicos', 'banda nortena'],
      neighbors: ['latin_pop', 'balada', 'cumbia'] },
    cumbia: { label: 'Cumbia / tropical', tempo: [88, 108], f: { energy: .7, danceability: .8, valence: .72, acousticness: .3, speechiness: .06, instrumentalness: .05 },
      genres: ['cumbia', 'salsa y tropical', 'tropical'], words: ['cumbia', 'salsa', 'bachata'],
      queries: ['cumbia rebajada', 'cumbia sonidera', 'cumbia mexicana', 'salsa bachata tropical'],
      neighbors: ['regional', 'latin_pop', 'reggaeton'] },
    jazz: { label: 'Jazz / bossa / instrumental', tempo: [80, 140], f: { energy: .5, danceability: .55, valence: .6, acousticness: .6, speechiness: .04, instrumentalness: .55 },
      genres: ['jazz', 'bossa'], words: ['jazz', 'bossa', 'swing'],
      queries: ['jazz instrumental', 'bossa nova', 'jazz latino', 'smooth jazz'],
      neighbors: ['balada', 'rnb'] }
  };
  var FEATS = ['energy', 'danceability', 'valence', 'acousticness', 'speechiness', 'instrumentalness'];

  /* Mundos (familias): el candado general. Energía/BPM parecidos NUNCA
     cruzan de mundo: big room no recomienda metal, regional no recomienda
     dubstep, cumbia no recomienda trap, etc., en ningún modo estricto. */
  var SCENE_FAMILY = { reggaeton: 'latin_urban', moombahton: 'electronic', trap: 'electronic',
    dubstep: 'electronic', hardstyle: 'electronic', big_room: 'electronic',
    progressive_house: 'electronic', house: 'electronic', phonk: 'phonk',
    trap_latino: 'latin_urban', rap: 'hiphop', latin_pop: 'latin_pop', pop_dance: 'pop',
    rnb: 'pop', balada: 'pop', rock: 'guitar', metal: 'guitar', regional: 'regional',
    cumbia: 'tropical', jazz: 'jazz' };
  var FAMILY_COMPAT = {
    electronic: ['electronic', 'phonk', 'pop', 'latin_urban', 'hiphop'],
    phonk: ['phonk', 'electronic', 'hiphop'],
    latin_urban: ['latin_urban', 'latin_pop', 'electronic', 'hiphop', 'tropical'],
    hiphop: ['hiphop', 'latin_urban', 'electronic', 'phonk', 'pop'],
    latin_pop: ['latin_pop', 'latin_urban', 'pop', 'tropical', 'regional'],
    pop: ['pop', 'latin_pop', 'electronic', 'guitar', 'jazz'],
    guitar: ['guitar', 'pop'],
    regional: ['regional', 'tropical', 'latin_pop'],
    tropical: ['tropical', 'regional', 'latin_pop', 'latin_urban'],
    jazz: ['jazz', 'pop']
  };
  function familyCompat(a, b) {
    if (!a || !b) return true;
    return (FAMILY_COMPAT[a] || []).indexOf(b) >= 0;
  }
  /* Género de catálogo (iTunes ES/EN) -> mundo. Orden importa. */
  function genreFamily(genre) {
    var g = ' ' + norm(genre || '') + ' ';
    if (!g.trim()) return null;
    if (/musica mexicana|regional mexican|corridos|banda|norteno|mariachi|ranchera|sinaloense|grupera/.test(g)) return 'regional';
    if (/cumbia|salsa|bachata|merengue|tropical|vallenato/.test(g)) return 'tropical';
    if (/urbano latino|reggaeton|dembow/.test(g)) return 'latin_urban';
    if (/pop latino|latin pop/.test(g)) return 'latin_pop';
    if (/\bmetal\b|hard rock|punk|grunge/.test(g)) return 'guitar';
    if (/\brock\b|alternativ|indie/.test(g)) return 'guitar';
    if (/hip hop|\brap\b/.test(g)) return 'hiphop';
    if (/\bfunk\b/.test(g)) return 'hiphop';
    if (/\bdance\b|electronica|electronic|\bedm\b|\bhouse\b|techno|trance|dubstep|drum and bass/.test(g)) return 'electronic';
    if (/r&b|\bsoul\b/.test(g)) return 'pop';
    if (/\bjazz\b|bossa|blues/.test(g)) return 'jazz';
    if (/balada|cantautor|romantica/.test(g)) return 'pop';
    if (/\blatin\b|latino/.test(g)) return 'latin_pop';
    if (/\bpop\b/.test(g)) return 'pop';
    if (/country|folk/.test(g)) return 'guitar';
    if (/clasica|classical/.test(g)) return 'jazz';
    return null;
  }
  /* Peso del género por escena: "Dance" es big room/house, no phonk;
     "Hip-Hop/Rap" es phonk/rap, no big room. Sin esto, una big room
     oscura e instrumental se clasificaba phonk (fallo real 2026-12-15). */
  var GENRE_WEIGHTS = {
    reggaeton: { 'urbano latino': 26, reggaeton: 26, latino: 10, latin: 8 },
    moombahton: { dance: 16, electronica: 14, electronic: 14, 'urbano latino': 12 },
    trap: { dance: 14, electronica: 14, electronic: 14, 'hip hop': 12 },
    dubstep: { dance: 20, electronica: 20, electronic: 20 },
    hardstyle: { dance: 20, electronica: 20, electronic: 20 },
    big_room: { dance: 24, electronica: 22, electronic: 22, house: 12 },
    progressive_house: { dance: 22, electronica: 20, electronic: 20, house: 16 },
    house: { house: 26, dance: 24, electronica: 16, electronic: 16 },
    phonk: { 'hip hop': 22, funk: 18, dance: 4, electronic: 6, electronica: 6 },
    trap_latino: { 'urbano latino': 22, 'hip hop': 14, trap: 18 },
    rap: { 'hip hop': 26, rap: 24 },
    latin_pop: { 'pop latino': 24, latino: 14, latin: 14, 'urbano latino': 10 },
    pop_dance: { pop: 20, dance: 14 },
    rnb: { 'r&b': 24, soul: 22 },
    balada: { balada: 24, cantautor: 20, romantica: 20, pop: 16 },
    rock: { rock: 24, alternativa: 18, alternative: 18, indie: 14 },
    metal: { metal: 28, 'hard rock': 20, rock: 6 },
    regional: { 'musica mexicana': 26, 'regional mexican': 26, corridos: 22, banda: 20, norteno: 20 },
    cumbia: { cumbia: 26, tropical: 20, salsa: 18 },
    jazz: { jazz: 26, bossa: 20 }
  };
  function genreWeight(sceneKey, genre) {
    var g = norm(genre || ''), table = GENRE_WEIGHTS[sceneKey] || {}, best = 0;
    Object.keys(table).forEach(function (k) {
      if (g && g.indexOf(norm(k)) >= 0) best = Math.max(best, table[k]);
    });
    return best;
  }

  function tempoVariants(tempo) {
    /* Medio/doble tiempo solo donde es real (trap/reggaetón lentos):
       un metal a 140 no es "el doble" de nada ni una big room a 128
       equivale a 64. */
    var v = [tempo];
    if (tempo < 92) v.push(tempo * 2);
    if (tempo > 118) v.push(tempo / 2);
    return v;
  }
  function tempoFit(tempo, ranges) {
    if (!tempo) return 0.5;
    var best = 0;
    for (var i = 0; i < ranges.length; i += 2) {
      var lo = ranges[i], hi = ranges[i + 1];
      tempoVariants(tempo).forEach(function (t) {
        if (t >= lo && t <= hi) best = Math.max(best, 1);
        else {
          var d = t < lo ? lo - t : t - hi;
          best = Math.max(best, clamp(1 - d / 16, 0, 1));
        }
      });
    }
    return best;
  }
  /* Pesos: baile/instrumental/acústica/vocal separan mundos; la energía
     sola no (metal y big room comparten energía alta). */
  var FEAT_W = { energy: .7, danceability: 1.35, valence: .8, acousticness: 1.25, speechiness: 1.1, instrumentalness: 1.4 };
  function featureDist(a, b) {
    if (!a || !b) return null;
    var sum = 0, wsum = 0;
    FEATS.forEach(function (k) {
      if (typeof a[k] === 'number' && typeof b[k] === 'number') {
        sum += FEAT_W[k] * Math.pow(a[k] - b[k], 2); wsum += FEAT_W[k];
      }
    });
    return wsum ? Math.sqrt(sum / wsum) : null;
  }
  function tempoDist(a, b) {
    if (!a || !b) return null;
    var d = Math.abs(a - b);
    tempoVariants(a).forEach(function (t) { d = Math.min(d, Math.abs(t - b)); });
    tempoVariants(b).forEach(function (t) { d = Math.min(d, Math.abs(a - t)); });
    return clamp(1 - d / 45, 0, 1);
  }

  /* Clasifica LA CANCIÓN: features del track + género del track + palabras del
     título/álbum. El nombre del artista NO entra en la clasificación. */
  function classify(track, features) {
    var gFam = genreFamily(track.genre);
    var text = ' ' + norm(track.title + ' ' + (track.album || '')) + ' ';
    var hasSignal = !!features || !!gFam;
    var scored = Object.keys(SCENES).map(function (key) {
      var s = SCENES[key], score = 0, why = [];
      if (features) {
        var d = featureDist(features, s.f);
        score += (1 - clamp(d / 0.45, 0, 1)) * 42;
        var tf = tempoFit(features.tempo, s.tempo);
        score += tf * 26;
        /* Energía extrema no es pop/balada aunque el resto se parezca. */
        var eDiff = Math.abs(features.energy - s.f.energy);
        if (eDiff > 0.24) score -= (eDiff - 0.24) * 70;
        if (!gFam && features.energy > 0.9 && features.acousticness < 0.1 &&
            ['pop_dance', 'latin_pop', 'balada', 'rnb'].indexOf(key) >= 0) score -= 22;
        /* Jazz/balada/regional sin acústica ni género que lo respalde: no. */
        if (features.acousticness < 0.15 && ['jazz', 'balada', 'regional'].indexOf(key) >= 0 &&
            genreWeight(key, track.genre) < 14) score -= 26;
        if (tf > 0.92) why.push('pulso ~' + Math.round(features.tempo) + ' BPM típico de ' + s.label.toLowerCase());
      }
      var gw = genreWeight(key, track.genre);
      if (gw) { score += gw; why.push('género del track: ' + track.genre); }
      else if (gFam && familyCompat(SCENE_FAMILY[key], gFam)) score += 5;
      /* Candado de mundo al clasificar: género Dance jamás clasifica
         metal/rock/regional aunque la energía coincida, y viceversa. */
      if (gFam && !familyCompat(SCENE_FAMILY[key], gFam)) score -= 42;
      var wordScore = 0;
      s.words.forEach(function (w) {
        if (text.indexOf(' ' + norm(w)) >= 0 || text.indexOf(norm(w) + ' ') >= 0) {
          wordScore += 13; why.push('señal en el título/álbum: «' + w + '»');
          if (/phonk|dubstep|hardstyle|reggaeton|dembow|perreo|cumbia|corrido|metal|moombahton|big room|house|jazz|bossa|balada|trap latino/.test(norm(w))) hasSignal = true;
        }
      });
      score += Math.min(wordScore, 16);
      return { key: key, label: s.label, score: score, why: why };
    }).sort(function (a, b) { return b.score - a.score; });
    var top = scored[0], second = scored[1];
    if (!hasSignal || top.score <= 0) {
      /* Sin género, sin features y sin señales: NO inventar escena
         (antes caía a la primera de la lista: reggaetón). */
      return { scene: 'unknown', label: 'Mundo por confirmar', confidence: 'baja', why: [],
        margin: 0, alternatives: [], neighbors: [] };
    }
    var margin = top.score - second.score;
    var confidence = !features ? (margin >= 18 ? 'media' : 'baja') : (margin >= 14 ? 'alta' : 'media');
    return { scene: top.key, label: top.label, confidence: confidence, why: top.why, margin: margin,
      alternatives: scored.slice(1, 4).map(function (x) { return { key: x.key, label: x.label, score: Math.round(x.score) }; }),
      neighbors: SCENES[top.key].neighbors || [] };
  }

  function moodLabel(f) {
    if (!f) return 'sin datos de audio';
    if (f.valence >= 0.65 && f.energy >= 0.65) return 'fiesta / arriba';
    if (f.valence >= 0.6) return 'alegre';
    if (f.valence <= 0.35 && f.energy >= 0.75) return 'oscuro e intenso';
    if (f.valence <= 0.35) return 'melancólico';
    if (f.energy >= 0.8) return 'intenso';
    if (f.energy <= 0.45) return 'tranquilo';
    return 'equilibrado';
  }

  /* ---------- APIs (sin claves) ---------- */
  var cache = {};
  function fetchJson(url, timeoutMs) {
    if (cache[url]) return Promise.resolve(cache[url]);
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 9000) : null;
    var req = fetch(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) { cache[url] = j; return j; });
    /* Timeout duro aunque no haya AbortController (visor viejo). */
    return Promise.race([req, new Promise(function (_, rej) {
      setTimeout(function () { rej(new Error('tiempo de espera agotado')); }, timeoutMs || 9000);
    })]);
  }
  /* JSONP genérico: carga un <script> con callback, no depende de CORS.
     Es el mecanismo que la v6 usaba para el autocompletado en vivo. */
  var jsonpSeq = 0;
  function jsonp(url, timeoutMs) {
    if (typeof document === 'undefined' || !document.body) return Promise.reject(new Error('sin DOM'));
    if (cache[url]) return Promise.resolve(cache[url]);
    return new Promise(function (resolve, reject) {
      var cb = '__radarCb_' + Date.now() + '_' + (++jsonpSeq);
      var script = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { finish(new Error('tiempo de espera agotado')); }, timeoutMs || 7000);
      function finish(err, v) { if (done) return; done = true; clearTimeout(timer);
        try { delete root[cb]; } catch (e) { root[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        if (err) reject(err); else { cache[url] = v; resolve(v); } }
      root[cb] = function (d) { finish(null, d); };
      script.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'callback=' + encodeURIComponent(cb);
      script.onerror = function () { finish(new Error('no cargó el catálogo')); };
      document.body.appendChild(script);
    });
  }

  /* Transporte EXACTO de la v6 de Miguel (el que sí le funcionaba en su
     visor): callback __radarJsonp_<ts>_<seq>, sufijo output=jsonp&callback=,
     script en document.body, timeout 5500, error/timeout resuelven null.
     OJO verificado 2026-12-15: ese sufijo es válido en Deezer, pero iTunes
     lo rechaza con 400 "Invalid value(s) for key(s): [output]"; o sea la
     pata iTunes de la v6 nunca respondió y quien traía las canciones al
     escribir era Deezer en paralelo. Por eso este transporte exacto se usa
     para Deezer, e iTunes va con callback sin output. */
  var jsonpSeqV6 = 0;
  function fetchJsonpV6(url, timeoutMs) {
    return new Promise(function (resolve) {
      var cbName = '__radarJsonp_' + Date.now() + '_' + (++jsonpSeqV6);
      var script = document.createElement('script');
      var sep = url.indexOf('?') >= 0 ? '&' : '?';
      var settled = false;
      var timer = null;
      function cleanup() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { delete root[cbName]; } catch (e) { root[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      }
      timer = setTimeout(function () { cleanup(); resolve(null); }, timeoutMs || 6000);
      root[cbName] = function (data) { cleanup(); resolve(data || null); };
      script.src = url + sep + 'output=jsonp&callback=' + encodeURIComponent(cbName);
      script.onerror = function () { cleanup(); resolve(null); };
      document.body.appendChild(script);
    });
  }
  function itunesRaw(term, limit) {
    /* Misma URL que la v6 (sin country); callback sin output=jsonp,
       porque iTunes rechaza output con 400 (verificado). */
    var url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(term) +
      '&media=music&entity=song&limit=' + (limit || 25);
    return jsonp(url, 5500).then(function (j) {
      if (!j || !Array.isArray(j.results)) throw new Error('respuesta rara');
      return j.results.map(fromItunes);
    });
  }
  function itunes(term, limit) {
    return itunesRaw(term, limit).catch(function () { return []; });
  }
  function fromItunes(r) {
    return { uid: 'it_' + r.trackId, title: r.trackName || '', artist: r.artistName || '',
      album: r.collectionName || '', genre: r.primaryGenreName || '',
      year: r.releaseDate ? +String(r.releaseDate).slice(0, 4) : null,
      duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : null,
      cover: r.artworkUrl100 ? String(r.artworkUrl100).replace('100x100bb', '300x300bb') : '',
      preview: r.previewUrl || '', explicit: r.trackExplicitness === 'explicit', source: 'iTunes' };
  }
  function reccoSearch(title, artist) {
    var url = 'https://api.reccobeats.com/v1/track/search?searchText=' + encodeURIComponent(baseTitle(title) || title) +
      '&artist=' + encodeURIComponent(splitArtists(artist)[0] || artist || '') + '&size=5';
    return fetchJson(url).then(function (j) { return j.content || []; }).catch(function () { return []; });
  }
  function reccoFeatures(id) {
    return fetchJson('https://api.reccobeats.com/v1/track/' + id + '/audio-features')
      .catch(function () { return null; });
  }
  function reccoRecommend(seedId, size) {
    return fetchJson('https://api.reccobeats.com/v1/track/recommendation?seeds=' + seedId + '&size=' + (size || 40))
      .then(function (j) { return (j.content || []).map(function (c) {
        return { uid: 'rc_' + c.id, reccoId: c.id, title: c.trackTitle || '',
          artist: (c.artists || []).map(function (a) { return a.name; }).join(', '),
          album: '', genre: '', year: null, duration: c.durationMs ? Math.round(c.durationMs / 1000) : null,
          cover: '', preview: '', popularity: (typeof c.popularity === 'number' ? c.popularity : null), source: 'ReccoBeats' };
      }); }).catch(function () { return []; });
  }
  /* Deezer vía JSONP (refuerzo opcional: si Akamai lo bloquea, se ignora). */
  function deezerJsonp(path, params) {
    /* URL y transporte tal cual la v6: api.deezer.com + URLSearchParams
       (espacios como +) + fetchJsonpV6 con output=jsonp&callback=. */
    var qs = (typeof URLSearchParams !== 'undefined')
      ? new URLSearchParams(params || {}).toString()
      : Object.keys(params || {}).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return fetchJsonpV6('https://api.deezer.com' + path + '?' + qs, 5500)
      .then(function (d) { return d && !d.error ? d : null; });
  }
  /* ReccoBeats por fetch: verificado con Origin: null, refleja CORS
     (access-control-allow-origin: null) y responde 200. Tercera pata. */
  function reccoCatalog(query) {
    var url = 'https://api.reccobeats.com/v1/track/search?searchText=' +
      encodeURIComponent(query) + '&size=15';
    return fetchJson(url, 5000).then(function (j) {
      return (j.content || []).map(function (c) {
        return { uid: 'rc_' + c.id, reccoId: c.id, title: c.trackTitle || '',
          artist: (c.artists || []).map(function (a) { return a.name; }).join(', '),
          album: '', genre: '', year: null,
          duration: c.durationMs ? Math.round(c.durationMs / 1000) : null,
          cover: '', preview: '',
          popularity: (typeof c.popularity === 'number' ? c.popularity : null),
          source: 'ReccoBeats' };
      });
    });
  }
  function fromDeezer(r) {
    return { uid: 'dz_' + r.id, deezerId: r.id, title: r.title || '',
      artist: (r.artist && r.artist.name) || '', album: (r.album && r.album.title) || '',
      genre: '', year: null, duration: r.duration || null,
      cover: (r.album && (r.album.cover_medium || r.album.cover_big)) || '',
      preview: r.preview || '', popularity: r.rank ? Math.round(r.rank / 10000) : null, source: 'Deezer' };
  }

  function matchRecco(track, list) {
    var bt = baseTitle(track.title), ma = mainArtist(track.artist), best = null, bestScore = -1;
    (list || []).forEach(function (c) {
      var s = 0;
      if (baseTitle(c.trackTitle) === bt) s += 50;
      else if (baseTitle(c.trackTitle).indexOf(bt) >= 0 || bt.indexOf(baseTitle(c.trackTitle)) >= 0) s += 25;
      var names = (c.artists || []).map(function (a) { return norm(a.name); });
      if (names.indexOf(ma) >= 0) s += 40;
      else if (names.some(function (n) { return n && ma && (n.indexOf(ma) >= 0 || ma.indexOf(n) >= 0); })) s += 32;
      if (track.duration && c.durationMs && Math.abs(track.duration - c.durationMs / 1000) <= 4) s += 10;
      s += (c.popularity || 0) / 20;
      if (s > bestScore) { bestScore = s; best = c; }
    });
    return bestScore >= 60 ? best : null;
  }

  /* Perfil de la canción base */
  function profileSeed(track) {
    /* Semilla de Deezer/ReccoBeats llega sin género: completarlo de iTunes
       ANTES de clasificar, o el mundo se adivina mal. */
    var pre = (!track.genre || !track.cover) ? enrichWithItunes(track) : Promise.resolve(track);
    return pre.then(function () {
      return reccoSearch(track.title, track.artist);
    }).then(function (list) {
      var m = matchRecco(track, list);
      if (!m) {
        return fetchJson('https://api.reccobeats.com/v1/track/search?searchText=' +
          encodeURIComponent(baseTitle(track.title)) + '&size=8')
          .then(function (j) { return matchRecco(track, j.content || []); })
          .catch(function () { return null; });
      }
      return m;
    }).then(function (m) {
      if (!m) return { track: track, features: null, reccoId: null, popularity: null };
      return reccoFeatures(m.id).then(function (f) {
        return { track: track, features: f, reccoId: m.id, popularity: m.popularity };
      });
    }).then(function (p) {
      p.classification = classify(track, p.features);
      p.mood = moodLabel(p.features);
      return p;
    });
  }

  /* Puntuación de un candidato contra el perfil (0-100) + razones */
  function scoreCandidate(cand, profile, opts) {
    opts = opts || {};
    var seed = profile.track, f = profile.features, cf = cand.features;
    var scene = SCENES[profile.classification.scene];
    var score = 0, reasons = [], parts = 0;
    if (f && cf) {
      var d = featureDist(f, cf);
      score += (1 - clamp(d / 0.42, 0, 1)) * 44; parts += 44;
      var td = tempoDist(f.tempo, cf.tempo);
      if (td !== null) { score += td * 16; parts += 16;
        if (td > 0.82) reasons.push('pulso parecido: ~' + Math.round(cf.tempo) + ' BPM vs ' + Math.round(f.tempo)); }
      if (Math.abs(f.energy - cf.energy) <= 0.14) reasons.push('energía parecida');
      if (Math.abs(f.valence - cf.valence) <= 0.16) reasons.push('mismo mood (' + moodLabel(cf) + ')');
      if (Math.abs(f.danceability - cf.danceability) <= 0.14 && f.danceability > 0.6) reasons.push('igual de bailable');
      if (f.acousticness > 0.4 && cf.acousticness > 0.35) reasons.push('también acústica');
      if (f.instrumentalness > 0.4 && cf.instrumentalness > 0.35) reasons.push('también instrumental');
      if (typeof f.key === 'number' && f.key === cf.key && f.mode === cf.mode) { score += 3; reasons.push('misma tonalidad'); }
      parts += 3;
    }
    var candScene = cand.classification ? cand.classification.scene : null;
    var seedFam = SCENE_FAMILY[profile.classification.scene];
    var candFam = SCENE_FAMILY[candScene];
    var candGenreFam = genreFamily(cand.genre);
    var worldClash = (candFam && seedFam && !familyCompat(seedFam, candFam)) ||
      (candGenreFam && seedFam && !familyCompat(seedFam, candGenreFam));
    if (candScene === profile.classification.scene) { score += 24; reasons.unshift('mismo mundo: ' + scene.label.toLowerCase()); }
    else if (profile.classification.neighbors.indexOf(candScene) >= 0) { score += 13; reasons.unshift('escena vecina: ' + (SCENES[candScene] || {}).label); }
    else if (candScene && candScene !== 'unknown') { score -= 18; }
    parts += 24;
    if (cand.genre && seed.genre && norm(cand.genre) === norm(seed.genre)) { score += 6; reasons.push('mismo género de catálogo (' + cand.genre + ')'); }
    else if (genreWeight(profile.classification.scene, cand.genre) >= 14) { score += 5; reasons.push('género afín (' + cand.genre + ')'); }
    parts += 6;
    /* Choque de mundo: castigo duro y techo de %, la energía no lo salva. */
    if (worldClash) score -= 48;
    if (cand.year && seed.year && Math.abs(cand.year - seed.year) <= 4) { score += 4; reasons.push('misma época (' + cand.year + ')'); }
    parts += 4;
    /* Mismo artista: alguna está bien, pero sin bono; mismo álbum
       penaliza para descubrir otros artistas, no repetir el disco. */
    if (cand.album && seed.album && norm(cand.album) === norm(seed.album)) score -= 7;
    /* Popularidad según control: descubrimiento vs hits */
    var pop = (typeof cand.popularity === 'number') ? cand.popularity : 45;
    var disc = (typeof opts.discovery === 'number') ? opts.discovery : 0.5; /* 0 hits, 1 descubrimiento */
    score += ((1 - disc) * (pop / 100) + disc * (1 - Math.abs(pop - 42) / 58)) * 6;
    parts += 6;
    if (opts.energyShift && cf) score -= Math.abs((f ? f.energy : 0.7) + opts.energyShift - cf.energy) * 14;
    if (opts.moodShift && cf) score -= Math.abs((f ? f.valence : 0.5) + opts.moodShift - cf.valence) * 12;
    if (isVersion(cand) && !isVersion(seed)) score -= 9;
    if (/^(big room house|big room festival|drift phonk|phonk drift|moombahton|reggaeton|dembow|house music|dubstep|hardstyle|trap music|festival)$/.test(baseTitle(cand.title))) score -= 10;
    var pct = clamp(Math.round(score / Math.max(parts, 1) * 100), 1, 99);
    if (!f || !cf) pct = Math.min(pct, 64); /* sin audio-features no se presume precisión */
    if (worldClash) pct = Math.min(pct, 32);
    return { score: score, pct: pct, reasons: reasons.slice(0, 4), worldClash: !!worldClash };
  }

  /* Re-ranking MMR: variadas pero dentro del perfil */
  function diversify(scored, opts) {
    opts = opts || {};
    var lambda = opts.similarity === 'strict' ? 0.88 : opts.similarity === 'explore' ? 0.62 : 0.76;
    var maxPerArtist = 2, out = [], counts = {}, pool = scored.slice();
    while (pool.length && out.length < (opts.limit || 30)) {
      var bestIdx = -1, bestVal = -Infinity;
      for (var i = 0; i < pool.length; i++) {
        var c = pool[i], a = mainArtist(c.artist);
        if ((counts[a] || 0) >= maxPerArtist) continue;
        if (out.length && mainArtist(out[out.length - 1].artist) === a) continue;
        var redundancy = 0;
        out.forEach(function (o) {
          if (mainArtist(o.artist) === a) redundancy = Math.max(redundancy, 0.55);
          if (o.album && c.album && norm(o.album) === norm(c.album)) redundancy = Math.max(redundancy, 0.75);
          if (baseTitle(o.title) === baseTitle(c.title)) redundancy = Math.max(redundancy, 0.8);
          if (o.classification && c.classification && o.classification.scene === c.classification.scene) redundancy = Math.max(redundancy, 0.28);
          if (o.features && c.features) {
            var d = featureDist(o.features, c.features);
            if (d !== null) redundancy = Math.max(redundancy, clamp(1 - d / 0.3, 0, 1) * 0.5);
          }
        });
        var val = lambda * (c._score / 100) - (1 - lambda) * redundancy;
        if (val > bestVal) { bestVal = val; bestIdx = i; }
      }
      if (bestIdx < 0) break;
      var chosen = pool.splice(bestIdx, 1)[0];
      counts[mainArtist(chosen.artist)] = (counts[mainArtist(chosen.artist)] || 0) + 1;
      out.push(chosen);
    }
    return out;
  }

  function applyMatch(track, m) {
    track.cover = track.cover || m.cover; track.preview = track.preview || m.preview;
    track.genre = track.genre || m.genre; track.album = track.album || m.album;
    track.year = track.year || m.year; track.duration = track.duration || m.duration;
  }
  function enrichWithItunes(track) {
    if (track.cover && track.preview && track.genre) return Promise.resolve(track);
    return itunes(track.artist + ' ' + baseTitle(track.title), 6).then(function (list) {
      /* Match estricto: jamás copiar el género de otra canción. */
      var m = null, bt = baseTitle(track.title), ma = mainArtist(track.artist);
      list.forEach(function (c) {
        if (m) return;
        var cb = baseTitle(c.title), ca = mainArtist(c.artist);
        var titleOk = cb === bt || cb.indexOf(bt) >= 0 || bt.indexOf(cb) >= 0;
        var artistOk = ca === ma || norm(c.artist).indexOf(ma) >= 0 || ma.indexOf(ca) >= 0;
        if (titleOk && artistOk) m = c;
      });
      if (!m) {
        return itunes(baseTitle(track.title), 10).then(function (list2) {
          list2.forEach(function (c) {
            if (m) return;
            var ca2 = mainArtist(c.artist);
            if (baseTitle(c.title) === bt && (ca2 === ma || norm(c.artist).indexOf(ma) >= 0) &&
                (!track.duration || !c.duration || Math.abs(track.duration - c.duration) <= 6)) m = c;
          });
          if (m) applyMatch(track, m);
          return track;
        });
      }
      if (m) {
        track.genre = track.genre || m.genre; track.album = track.album || m.album;
        track.year = track.year || m.year; track.duration = track.duration || m.duration;
      }
      return track;
    });
  }
  function enrichFeatures(track) {
    if (track.features || track._featTried) return Promise.resolve(track);
    track._featTried = true;
    var p = track.reccoId ? Promise.resolve(track.reccoId)
      : reccoSearch(track.title, track.artist).then(function (list) {
          var m = matchRecco(track, list);
          if (m) { track.reccoId = m.id; if (track.popularity == null) track.popularity = m.popularity; }
          return track.reccoId;
        });
    return p.then(function (id) {
      if (!id) return track;
      return reccoFeatures(id).then(function (f) { track.features = f; return track; });
    });
  }
  function inBatches(items, size, fn) {
    var out = [], i = 0;
    function next() {
      if (i >= items.length) return Promise.resolve(out);
      var slice = items.slice(i, i + size); i += size;
      return Promise.all(slice.map(fn)).then(function (r) { out = out.concat(r); return next(); });
    }
    return next();
  }

  /* Candado general de mundo según modo. En "muy parecidas" solo entra
     la misma escena o vecina compatible, con género que no contradiga;
     sin género conocido no se cuela por energía sola. Si faltan afines,
     se devuelven menos resultados: nunca se rellena con otro género. */
  function passesGate(cand, profile, similarity) {
    var seedScene = profile.classification.scene;
    if (seedScene === 'unknown') return true;
    var seedFam = SCENE_FAMILY[seedScene];
    var candScene = cand.classification ? cand.classification.scene : 'unknown';
    var candFam = SCENE_FAMILY[candScene];
    var gFam = genreFamily(cand.genre);
    var isNeighbor = profile.classification.neighbors.indexOf(candScene) >= 0;
    var genreClash = gFam && !familyCompat(seedFam, gFam);
    var sceneClash = candFam && !familyCompat(seedFam, candFam);
    if (similarity === 'strict') {
      if (genreClash || sceneClash) return false;
      if (candScene !== seedScene && !isNeighbor) return false;
      if (!cand.genre) {
        /* Sin género: solo si la escena medida es la misma con margen
           claro y hay audio-features que lo respalden. */
        if (!(candScene === seedScene && cand.features &&
              cand.classification && cand.classification.margin >= 16)) return false;
      }
      return true;
    }
    if (similarity === 'explore') {
      if ((genreClash || sceneClash) && !isNeighbor) return false;
      return candScene === seedScene || isNeighbor || familyCompat(seedFam, candFam);
    }
    /* Equilibrado */
    if (genreClash || sceneClash) return false;
    return candScene === seedScene || isNeighbor || (candFam && candFam === seedFam);
  }

  /* Flujo completo: perfil -> candidatos de varias semillas -> score -> MMR */
  function recommend(seedTrack, opts, onProgress) {
    opts = opts || {};
    var progress = onProgress || function () {};
    progress('Analizando la canción base…');
    return profileSeed(seedTrack).then(function (profile) {
      var sceneKey = profile.classification.scene;
      var scene = SCENES[sceneKey] || null;
      progress(scene ? 'Buscando en el mundo de ' + scene.label.toLowerCase() + '…'
                     : 'Buscando canciones afines…');
      var jobs = [];
      if (profile.reccoId) jobs.push(reccoRecommend(profile.reccoId, 50));
      if (scene) {
        scene.queries.forEach(function (q) { jobs.push(itunes(q, 25)); });
        profile.classification.neighbors.slice(0, 2).forEach(function (n) {
          if (SCENES[n]) jobs.push(itunes(SCENES[n].queries[0], 18));
        });
        var collabs = splitArtists(seedTrack.artist).slice(1);
        collabs.slice(0, 2).forEach(function (c) { jobs.push(itunes(c + ' ' + scene.queries[0].split(' ')[0], 15)); });
        jobs.push(deezerJsonp('/search', { q: scene.queries[0], limit: 25 }).then(function (d) {
          return d && d.data ? d.data.map(fromDeezer) : [];
        }));
      } else {
        /* Mundo desconocido: solo recomendación por semilla + catálogo del
           artista, sin inventar escena ni consultas de otro género. */
        jobs.push(itunes(seedTrack.artist, 20));
      }
      return Promise.all(jobs).then(function (pools) {
        var seen = {}, pool = [];
        seen[trackKey(seedTrack)] = true;
        pools.forEach(function (list) { (list || []).forEach(function (t) {
          var k = trackKey(t);
          if (!t.title || seen[k]) return;
          if (baseTitle(t.title) === baseTitle(seedTrack.title)) return;
          seen[k] = true; pool.push(t);
        }); });
        progress('Midiendo ' + pool.length + ' candidatas contra la canción…');
        var seedFam = SCENE_FAMILY[sceneKey];
        pool.forEach(function (t) { t.classification = classify(t, null); });
        pool.sort(function (a, b) {
          function rank(t) {
            var s = 0, gFam = genreFamily(t.genre);
            if (t.classification.scene === sceneKey) s += 30;
            else if (profile.classification.neighbors.indexOf(t.classification.scene) >= 0) s += 14;
            else if (SCENE_FAMILY[t.classification.scene] === seedFam) s += 6;
            if (gFam && seedFam && !familyCompat(seedFam, gFam)) s -= 60;
            if (genreWeight(sceneKey, t.genre) >= 14) s += 12;
            if (t.genre) s += 5;
            if (t.reccoId) s += 16;
            if (typeof t.popularity === 'number') s += Math.min(8, t.popularity / 12);
            if (t.preview) s += 4;
            if (isVersion(t)) s -= 8;
            return s;
          }
          return rank(b) - rank(a);
        });
        function measure(list) {
          return inBatches(list, 8, enrichFeatures).then(function () {
            /* Género ANTES de clasificar/puntuar: las candidatas de
               ReccoBeats llegan sin género y así se colaba el metal. */
            var needGenre = list.filter(function (t) { return !t.genre; });
            return inBatches(needGenre, 12, enrichWithItunes);
          }).then(function () {
            list.forEach(function (t) { t.classification = classify(t, t.features || null); });
            return list;
          });
        }
        function scoreAll(list) {
          return list.filter(function (t) {
            if (opts.excludeSameArtist && mainArtist(t.artist) === mainArtist(seedTrack.artist)) return false;
            return passesGate(t, profile, opts.similarity);
          }).map(function (t) {
            var sc = scoreCandidate(t, profile, opts);
            t.pct = sc.pct; t._score = sc.pct - (t.features ? 0 : 18); t.reasons = sc.reasons;
            return t;
          }).sort(function (a, b) { return b._score - a._score; });
        }
        var first = pool.slice(0, 36);
        pool.slice(36).forEach(function (t) {
          if (first.length < 52 && t.reccoId) first.push(t);
        });
        var rest = pool.filter(function (t) { return first.indexOf(t) < 0; }).slice(0, 36);
        return measure(first).then(function () {
          var scored = scoreAll(first);
          /* Si el candado deja pocas, medir más candidatas afines en vez
             de rellenar con otro mundo. */
          if (scored.length < 14 && rest.length) {
            return measure(rest).then(function () { return scoreAll(first.concat(rest)); });
          }
          return scored;
        }).then(function (scored) {
          var floor = opts.similarity === 'strict' ? 58 : opts.similarity === 'explore' ? 30 : 42;
          var filtered = scored.filter(function (t) { return t.pct >= floor; });
          if (filtered.length < 10) filtered = scored.slice(0, Math.max(10, filtered.length));
          var ranked = diversify(filtered, { similarity: opts.similarity, limit: 36 });
          progress('Completando portadas y previews…');
          return inBatches(ranked, 12, enrichWithItunes).then(function () {
            if (opts.onlyPreview) ranked = ranked.filter(function (t) { return t.preview; });
            return { profile: profile, results: ranked, poolSize: pool.length };
          });
        });
      });
    });
  }

  function mergeCatalog(pools, query) {
    var seen = {}, out = [], q = norm(query);
    pools.forEach(function (list) { (list || []).forEach(function (t) {
      var k = trackKey(t);
      if (seen[k]) {
        var prev = seen[k];
        prev.preview = prev.preview || t.preview; prev.cover = prev.cover || t.cover;
        prev.genre = prev.genre || t.genre; return;
      }
      seen[k] = t; out.push(t);
    }); });
    out.sort(function (a, b) {
      function sc(t) {
        var hay = norm(t.artist + ' ' + t.title), v = 0;
        if (hay.indexOf(q) >= 0) v += 40;
        q.split(' ').forEach(function (w) { if (w.length > 2 && hay.indexOf(w) >= 0) v += 8; });
        if (t.preview) v += 4; if (isVersion(t)) v -= 22;
        if (/originally performed|karaoke|tribute|backing|lullaby|8 bit|office|cover band/i.test(t.title + ' ' + t.artist)) v -= 40;
        if (q.indexOf(mainArtist(t.artist)) >= 0 && mainArtist(t.artist).length > 3) v += 30;
        return v;
      }
      return sc(b) - sc(a);
    });
    return out.slice(0, 18);
  }
  /* Buscador/autocompletado en CARRERA paralela, como la v6 (que lanzaba
     Deezer e iTunes a la vez con Promise.all), no en serie como la v8
     (iTunes 7s -> fetch 7s -> Deezer: si el primer transporte moría en el
     visor, el usuario esperaba ~18s y recibía "revisa tu conexión").
     Gana el primer transporte que devuelva canciones; si todos fallan,
     el error lleva código corto por transporte para diagnóstico. */
  function searchCatalog(query) {
    var legs = [
      { tag: 'DZ', run: function () {
          return deezerJsonp('/search', { q: query, limit: 25 }).then(function (d) {
            if (!d) throw new Error('sin respuesta');
            return (d.data || []).map(fromDeezer);
          }); } },
      { tag: 'IT', run: function () { return itunesRaw(query, 15); } },
      { tag: 'RC', run: function () { return reccoCatalog(query); } }
    ];
    return new Promise(function (resolve, reject) {
      var pending = legs.length, codes = [], done = false;
      legs.forEach(function (leg) {
        var settled = false;
        function fail(why) {
          if (settled) return; settled = true;
          codes.push(leg.tag + ':' + why);
          if (--pending === 0 && !done) {
            var err = new Error('sin respuesta del catálogo');
            err.code = codes.join(' ');
            reject(err);
          }
        }
        try {
          leg.run().then(function (list) {
            if (settled) return;
            if (list && list.length) {
              settled = true;
              if (!done) { done = true; resolve(mergeCatalog([list], query)); }
            } else fail('vacío');
          }, function (e) { fail(e && e.message ? String(e.message).slice(0, 24) : 'error'); });
        } catch (e) { fail('error'); }
      });
    });
  }

  var api = { norm: norm, baseTitle: baseTitle, mainArtist: mainArtist, trackKey: trackKey,
    SCENES: SCENES, classify: classify, moodLabel: moodLabel, profileSeed: profileSeed,
    scoreCandidate: scoreCandidate, diversify: diversify, recommend: recommend,
    searchCatalog: searchCatalog, itunes: itunes, _cache: cache, _jsonp: jsonp,
    _genreFamily: genreFamily, _sceneFamily: SCENE_FAMILY, _familyCompat: familyCompat, _passesGate: passesGate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RadarEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
