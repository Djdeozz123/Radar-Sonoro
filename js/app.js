(function () {
  'use strict';
  var E = window.RadarEngine;
  /* Visor viejo: NodeList.forEach puede no existir */
  if (window.NodeList && !NodeList.prototype.forEach) {
    NodeList.prototype.forEach = Array.prototype.forEach;
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* Guardado seguro: el visor sandboxed puede lanzar SecurityError al leer localStorage */
  var memoryStore = {};
  var store = {
    get: function (k, fallback) {
      try { var v = window.localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
      catch (e) { return (k in memoryStore) ? memoryStore[k] : fallback; }
    },
    set: function (k, v) {
      memoryStore[k] = v;
      try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    }
  };
  var state = { seed: null, profile: null, results: [], shown: 18, searchSeq: 0, recSeq: 0,
    favs: store.get('radar_favs_v7', []), history: store.get('radar_history_v7', []),
    audio: new Audio(), playingKey: null };
  state.audio.preload = 'none';

  var ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.14v13.72c0 .8.87 1.3 1.56.88l10.5-6.86a1.04 1.04 0 0 0 0-1.76L9.56 4.26A1.04 1.04 0 0 0 8 5.14z"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.4" height="15" rx="1.4"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4"/></svg>';
  function loaderHtml(msg) {
    return '<div class="loadrow"><span class="radar" aria-hidden="true"></span>' +
      '<span class="grow">' + esc(msg) + '</span>' +
      '<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>';
  }
  function status(msg, isError) {
    var el = $('status');
    if (!msg) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = isError ? esc(msg) + ' <button type="button" id="retryBtn">Reintentar</button>'
                           : loaderHtml(msg);
    if (isError && state.seed) $('retryBtn').addEventListener('click', function () { runRecommend(state.seed); });
  }
  function fmtDur(s) { if (!s) return ''; return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function coverImg(t, cls) {
    return '<img class="' + (cls || 'cover') + '" loading="lazy" alt="" src="' + esc(t.cover || '') +
      '" onerror="this.style.visibility=\'hidden\'">';
  }
  function isFav(t) { return state.favs.some(function (f) { return E.trackKey(f) === E.trackKey(t); }); }

  /* ---------- Buscador con sugerencias en vivo (como la v6) ---------- */
  var debounce = null, lastQuery = '';
  function showDropdown(html) { var dd = $('dropdown'); dd.innerHTML = html; dd.classList.remove('hidden'); }
  function hideDropdown() { $('dropdown').classList.add('hidden'); }
  $('searchInput').addEventListener('input', function () {
    var q = this.value.trim();
    $('clearBtn').classList.toggle('hidden', !this.value);
    clearTimeout(debounce);
    if (q.length < 2) { hideDropdown(); return; }
    showDropdown('<div class="row">' + loaderHtml('Buscando «' + q + '»…') + '</div>');
    debounce = setTimeout(function () { doSearch(q); }, 260);
  });
  $('searchInput').addEventListener('focus', function () {
    var q = this.value.trim();
    if (q.length >= 2 && q !== lastQuery) doSearch(q);
    else if (q.length >= 2) $('dropdown').classList.remove('hidden');
  });
  $('clearBtn').addEventListener('click', function () {
    $('searchInput').value = ''; lastQuery = '';
    $('clearBtn').classList.add('hidden'); hideDropdown();
    $('searchInput').focus();
  });
  $('searchForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    clearTimeout(debounce);
    var q = $('searchInput').value.trim();
    if (q) doSearch(q, true);
  });
  document.addEventListener('click', function (ev) {
    if (!$('dropdown').contains(ev.target) && ev.target !== $('searchInput')) hideDropdown();
  });
  function doSearch(q, pickFirst) {
    var seq = ++state.searchSeq;
    showDropdown('<div class="row">' + loaderHtml('Buscando «' + q + '»…') + '</div>');
    E.searchCatalog(q).then(function (list) {
      if (seq !== state.searchSeq) return; /* respuesta vieja: no sobrescribe */
      lastQuery = q;
      if (!list.length) {
        showDropdown('<div class="row">Sin resultados para «' + esc(q) + '». Prueba artista + canción.</div>');
        return;
      }
      if (pickFirst) { hideDropdown(); selectSeed(list[0]); return; }
      showDropdown(list.map(function (t, i) {
        return '<button type="button" class="row" data-pick="' + i + '">' + coverImg(t) +
          '<span class="grow"><span class="title">' + esc(t.title) + '</span><br><span class="sub">' +
          esc(t.artist) + (t.album ? ' · ' + esc(t.album) : '') + (t.year ? ' · ' + t.year : '') +
          (t.genre ? ' · ' + esc(t.genre) : '') + (t.duration ? ' · ' + fmtDur(t.duration) : '') +
          '</span></span></button>';
      }).join(''));
      $('dropdown').querySelectorAll('[data-pick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          hideDropdown();
          selectSeed(list[+btn.getAttribute('data-pick')]);
        });
      });
    }).catch(function (err) {
      if (seq !== state.searchSeq) return;
      showDropdown('<div class="row"><span class="grow">Sin respuesta del catálogo (' +
        esc(err && err.code ? err.code : 'red') + ').</span>' +
        '<button type="button" id="searchRetryBtn">Reintentar</button></div>');
      var rb = $('searchRetryBtn');
      if (rb) rb.addEventListener('click', function () { doSearch(q, pickFirst); });
    });
  }

  /* ---------- Recomendación ---------- */
  function options() {
    return { similarity: $('optSimilarity').value, energyShift: +$('optEnergy').value,
      moodShift: +$('optMood').value, discovery: +$('optDiscovery').value,
      excludeSameArtist: $('optExcludeArtist').checked, onlyPreview: $('optOnlyPreview').checked };
  }
  ['optSimilarity', 'optEnergy', 'optMood', 'optDiscovery', 'optExcludeArtist', 'optOnlyPreview']
    .forEach(function (id) { $(id).addEventListener('change', function () { if (state.seed) runRecommend(state.seed); }); });

  function selectSeed(track) {
    state.seed = track;
    state.history = [track].concat(state.history.filter(function (h) { return E.trackKey(h) !== E.trackKey(track); })).slice(0, 20);
    store.set('radar_history_v7', state.history);
    renderHistory();
    switchTab('results');
    runRecommend(track);
  }
  function runRecommend(track) {
    var seq = ++state.recSeq;
    $('resultsSection').classList.add('hidden');
    status('Analizando «' + track.title + '»…');
    $('seedSection').classList.remove('hidden');
    $('seedSection').innerHTML = '<div class="skel"></div><div class="grid"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    E.recommend(track, options(), function (msg) { if (seq === state.recSeq) status(msg); })
      .then(function (out) {
        if (seq !== state.recSeq) return;
        state.profile = out.profile; state.results = out.results; state.shown = 18;
        status('');
        renderSeed(out.profile);
        $('controlsSection').classList.remove('hidden');
        renderResults();
        if (!out.results.length) status('No encontré similares con esos ajustes. Prueba «Explorar vecinos» o quita filtros.', true);
      }).catch(function (err) {
        if (seq !== state.recSeq) return;
        $('seedSection').innerHTML = '';
        status('Algo falló al buscar similares (' + (err && err.message ? err.message : 'red') + '). Revisa tu conexión.', true);
      });
  }
  function bar(label, v) {
    var pct = Math.round((v || 0) * 100);
    return '<div class="bar"><label><span>' + label + '</span><span>' + pct + '%</span></label>' +
      '<div class="track"><div class="fill" style="width:' + pct + '%"></div></div></div>';
  }
  function renderSeed(p) {
    var t = p.track, f = p.features, c = p.classification;
    var chips = ['<span class="chip">🎯 ' + esc(c.label) + '</span>',
      '<span class="chip">Confianza ' + esc(c.confidence) + '</span>',
      '<span class="chip">Mood: ' + esc(p.mood) + '</span>'];
    if (f) chips.push('<span class="chip">' + Math.round(f.tempo) + ' BPM</span>');
    if (t.genre) chips.push('<span class="chip">Género del track: ' + esc(t.genre) + '</span>');
    if (t.year) chips.push('<span class="chip">' + t.year + '</span>');
    $('seedSection').innerHTML = '<div class="card"><div class="seed">' + coverImg(t) +
      '<div class="grow"><div class="kicker">Canción base</div><h2>' + esc(t.title) + '</h2>' +
      '<div class="sub" style="font-size:15px">' + esc(t.artist) + (t.album ? ' · ' + esc(t.album) : '') + '</div>' +
      '<div class="chips">' + chips.join('') + '</div></div>' +
      (t.preview ? '<button type="button" class="play" data-play-seed data-play-key="' + esc(E.trackKey(t)) + '" aria-label="Escuchar preview de la canción base">' + ICON_PLAY + '</button>' : '') +
      '</div>' +
      (f ? '<div class="bars">' + bar('Energía', f.energy) + bar('Baile', f.danceability) +
        bar('Mood alegre', f.valence) + bar('Acústica', f.acousticness) +
        bar('Vocal / rapeada', f.speechiness) + bar('Instrumental', f.instrumentalness) + '</div>'
        : '<p class="small">Sin audio-features para esta grabación: el perfil se infirió del género del track y su título/álbum (confianza baja, sin cifras inventadas).</p>') +
      (c.why && c.why.length ? '<p class="small">Por qué este mundo: ' + esc(c.why.join(' · ')) + '.</p>' : '') +
      '</div>';
    var btn = $('seedSection').querySelector('[data-play-seed]');
    if (btn) btn.addEventListener('click', function () { togglePlay(t); });
  }

  function recCard(t, i) {
    var q = encodeURIComponent(t.artist + ' ' + t.title);
    return '<article class="rec anim-in" style="animation-delay:' + Math.min(i * 45, 405) + 'ms">' + coverImg(t) + '<div class="grow">' +
      '<div style="display:flex;justify-content:space-between;gap:8px"><div class="title">' + esc(t.title) + '</div>' +
      (typeof t.pct === 'number' ? '<div class="pct">' + t.pct + '%</div>' : '') + '</div>' +
      '<div class="sub">' + esc(t.artist) + (t.year ? ' · ' + t.year : '') + (t.genre ? ' · ' + esc(t.genre) : '') +
      (t.features ? ' · ' + Math.round(t.features.tempo) + ' BPM' : '') + '</div>' +
      (t.classification ? '<div class="sub">' + esc(t.classification.label) + '</div>' : '') +
      (t.reasons && t.reasons.length ? '<div class="reasons">✓ ' + esc(t.reasons.join(' · ')) + '</div>' : '') +
      '<div class="actions">' +
      (t.preview ? '<button type="button" class="playbtn" data-play="' + i + '" data-play-key="' + esc(E.trackKey(t)) + '" data-label="Preview" aria-label="Escuchar preview de ' + esc(t.title) + '"><span class="play-ico">' + ICON_PLAY + '</span><span>Preview</span></button>' : '') +
      '<button type="button" data-similar="' + i + '">Similares desde esta</button>' +
      '<button type="button" data-fav="' + i + '">' + (isFav(t) ? '♥ Guardada' : '♡ Favorita') + '</button>' +
      '<a target="_blank" rel="noopener" href="https://open.spotify.com/search/' + q + '">Spotify</a>' +
      '<a target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + q + '">YouTube</a>' +
      '</div></div></article>';
  }
  function bindCards(container, list) {
    container.querySelectorAll('[data-play]').forEach(function (b) {
      b.addEventListener('click', function () { togglePlay(list[+b.getAttribute('data-play')]); });
    });
    container.querySelectorAll('[data-similar]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = list[+b.getAttribute('data-similar')];
        $('searchInput').value = t.artist + ' ' + t.title;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        selectSeed(t);
      });
    });
    container.querySelectorAll('[data-fav]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = list[+b.getAttribute('data-fav')];
        if (isFav(t)) state.favs = state.favs.filter(function (f) { return E.trackKey(f) !== E.trackKey(t); });
        else state.favs.unshift(t);
        store.set('radar_favs_v7', state.favs);
        renderFavs(); renderResults();
      });
    });
  }
  function renderResults() {
    var list = state.results.slice(0, state.shown);
    $('resultsSection').classList.remove('hidden');
    $('recCount').textContent = state.results.length;
    $('results').innerHTML = list.map(recCard).join('') ||
      '<div class="card">Sin resultados con esos ajustes.</div>';
    bindCards($('results'), state.results);
    $('moreBtn').classList.toggle('hidden', state.shown >= state.results.length);
  }
  $('moreBtn').addEventListener('click', function () { state.shown += 18; renderResults(); });
  function listText() {
    return 'Radar Sonoro — similares a ' + (state.seed ? state.seed.title + ' — ' + state.seed.artist : '') + '\n' +
      state.results.map(function (t, i) { return (i + 1) + '. ' + t.title + ' — ' + t.artist + ' (' + t.pct + '%)'; }).join('\n');
  }
  $('copyListBtn').addEventListener('click', function () {
    var txt = listText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { status('Lista copiada.'); },
        function () { status('No se pudo copiar automáticamente.'); });
    } else status('Tu navegador no permite copiar automáticamente.');
  });
  $('shareListBtn').addEventListener('click', function () {
    if (navigator.share) navigator.share({ title: 'Radar Sonoro', text: listText() }).catch(function () {});
    else $('copyListBtn').click();
  });

  /* ---------- Favoritas / historial / tabs ---------- */
  function renderFavs() {
    $('favs').innerHTML = state.favs.length ? state.favs.map(recCard).join('') :
      '<div class="card">Aún no guardas favoritas. Toca ♡ en una recomendación.</div>';
    bindCards($('favs'), state.favs);
  }
  function renderHistory() {
    $('history').innerHTML = state.history.length ? state.history.map(recCard).join('') :
      '<div class="card">Tu historial aparecerá aquí.</div>';
    bindCards($('history'), state.history);
  }
  function switchTab(name) {
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-tab') === name ? 'true' : 'false');
    });
    $('favsSection').classList.toggle('hidden', name !== 'favs');
    $('historySection').classList.toggle('hidden', name !== 'history');
    if (name !== 'results') { $('resultsSection').classList.add('hidden'); }
    else if (state.results.length) $('resultsSection').classList.remove('hidden');
    if (name === 'favs') renderFavs();
    if (name === 'history') renderHistory();
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
  });

  /* ---------- Preview: un solo audio ---------- */
  function togglePlay(t) {
    if (!t || !t.preview) { status('Esta canción no trae preview en el catálogo.'); return; }
    var key = E.trackKey(t);
    if (state.playingKey === key && !state.audio.paused) { state.audio.pause(); return; }
    if (state.playingKey !== key) { state.audio.src = t.preview; state.playingKey = key; }
    $('player').classList.remove('hidden');
    $('playerCover').src = t.cover || '';
    $('playerTitle').textContent = t.title;
    $('playerArtist').textContent = t.artist;
    state.audio.play().catch(function () { status('No se pudo reproducir el preview.', true); });
  }
  $('playerToggle').addEventListener('click', function () {
    if (state.audio.paused) state.audio.play().catch(function () {}); else state.audio.pause();
  });
  function refreshPlayButtons() {
    var playing = !state.audio.paused && state.playingKey;
    document.querySelectorAll('[data-play-key]').forEach(function (b) {
      var isThis = playing && b.getAttribute('data-play-key') === state.playingKey;
      b.classList.toggle('playing', !!isThis);
      var ico = b.querySelector('.play-ico');
      var icon = isThis ? ICON_PAUSE : ICON_PLAY;
      if (ico) ico.innerHTML = icon;
      else if (b.classList.contains('play')) b.innerHTML = icon;
      if (b.getAttribute('data-label')) {
        var label = b.querySelectorAll('span')[1];
        if (label) label.textContent = isThis ? 'Pausar' : b.getAttribute('data-label');
      }
    });
    $('playerToggle').innerHTML = state.audio.paused ? ICON_PLAY : ICON_PAUSE;
    $('playerToggle').classList.toggle('playing', !state.audio.paused);
  }
  state.audio.addEventListener('play', refreshPlayButtons);
  state.audio.addEventListener('pause', refreshPlayButtons);
  state.audio.addEventListener('ended', refreshPlayButtons);
  state.audio.addEventListener('timeupdate', function () {
    var d = state.audio.duration || 30;
    $('progressFill').style.width = Math.min(100, state.audio.currentTime / d * 100) + '%';
    $('playerTimer').textContent = fmtDur(Math.floor(state.audio.currentTime)) + ' / ' + fmtDur(Math.floor(d));
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && !state.audio.paused) state.audio.pause();
  });
  $('playerToggle').innerHTML = ICON_PLAY;
  renderFavs(); renderHistory();
})();
