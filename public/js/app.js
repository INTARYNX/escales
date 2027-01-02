/* Escales — client (modèle Ports of Call) : cabine du capitaine, fret, soute, courtier, carte */
(function () {
  'use strict';
  const I18N = window.I18N, M = I18N.M;
  const WORLD = window.WORLD, GAMELIB = window.GAMELIB, MONDE = window.MONDE, ALEAS = window.ALEAS, TRAFIC = window.TRAFIC, PE = window.PE;
  const $ = function (id) { return document.getElementById(id); };

  let snap = null, myId = null, token = null, salon = 'principal', myName = '';
  let journal = [], journalSeq = 0;   // journal incrémental (revue m7) : on ne garde que les entrées nouvelles
  let view = 'port', panel = 'today', es = null, clockSkew = 0, toastTimer = null;
  let hCtx = null, cCtx = null, tCtx = null, lastH = 0, lastC = 0, lastTick = 0, paperSig = '', paperEff = '';
  let brokerFloor = 2, roomKind = '', sellAsk = null;   // sellAsk : navire dont la vente attend confirmation
  let bustAsk = false;   // dépôt de bilan avec des navires : un second clic confirme
  let coverOn = false;   // assurance de guerre cochée au départ
  let seaKn = null;   // vitesse choisie sur l'écran de haute mer : { key, kn }
  let pilotSt = null, pilotInp = null, pilotLast = 0, pilotDone = false, pilotMode = 'in', pendingSail = null, enterToastFor = 0;
  // trace des entrées du capitaine (une valeur par pas fixe) : c'est elle que le serveur rejoue (revue C2)
  let pilotSteps = [], pilotAcc = 0;
  let rescueSt = null, rescueInp = null, rescueLast = 0, rescueDone = false;
  let rescueSteps = [], rescueAcc = 0;   // trace des entrées : c'est le serveur qui la rejoue (revue C2)
  // champs de mer (glaces, hauts-fonds) : un mini-jeu de pilotage par champ, annoncé à mi-traversée
  const FIELDS = {
    ice:   { st: null, inp: null, last: 0, done: false, tries: 0, toastFor: 0, steps: null, acc: 0, key: 'ik', engine: 'ice', label: M('CHAMP D\'ICEBERGS'), hint: M('Atteins le cadre bleu à gauche, entre les icebergs') },
    shoal: { st: null, inp: null, last: 0, done: false, tries: 0, toastFor: 0, steps: null, acc: 0, key: 'sk', engine: 'sand', label: M('BANCS DE SABLE'), hint: M('Atteins le cadre bleu à gauche, entre les bancs de sable : si tu en touches un, le navire reste coincé') },
  };
  let pinsBuilt = false;
  let mapFocus = null, mapSeen = '', mapFleetSig = '';   // navire que la carte suit (null : le dernier à avoir agi)

  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function goodName(id) { for (const g of WORLD.GOODS) if (g.id === id) return g.name; return id; }
  function goodLow(id) { for (const g of WORLD.GOODS) if (g.id === id) return g.name.toLowerCase(); return id; }
  function portName(id) { const p = WORLD.portById(id); return p ? p.name : id; }
  function isQuarantined(id) { return !!(snap && snap.quarantine && snap.quarantine.indexOf(id) >= 0); }
  // un navire mal tenu s'infeste (l'astuce du jeu : tenir le navire en bon état)
  function drawRat(cv) {
    const g = cv.getContext('2d'), FUR = [112, 84, 66], PINK = [214, 148, 132];
    g.fillStyle = PE.lin(g, 0, 0, 0, 84, [[0, [70, 62, 58]], [0.72, [44, 40, 40]], [0.73, [120, 92, 64]], [1, [78, 56, 38]]]); g.fillRect(0, 0, 138, 84);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(76, 70, 48, 6, 0, 0, 7); g.fill();
    g.strokeStyle = PE.css(PINK); g.lineWidth = 3.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(106, 60); g.bezierCurveTo(134, 62, 134, 30, 118, 22); g.stroke();
    g.save(); g.translate(82, 50); g.scale(1.45, 1); PE.ball(g, 0, 0, 21, FUR); g.restore();
    PE.ball(g, 50, 34, 8, PINK); PE.ball(g, 38, 46, 15, PE.lum(FUR, 1.1)); PE.ball(g, 25, 51, 8, PE.lum(FUR, 1.15)); PE.ball(g, 36, 31, 9, PE.lum(FUR, 0.9)); PE.ball(g, 36, 32, 6, PINK);
    PE.ball(g, 18, 51, 3, PINK); PE.ball(g, 32, 43, 3, [20, 16, 18]); g.fillStyle = '#fff'; g.fillRect(31, 41, 1.6, 1.6); g.fillStyle = '#f4efd8'; g.fillRect(22, 58, 4, 5);
    for (let k = -1; k < 2; k++) PE.line(g, 20, 52, 4, 50 + k * 7, 'rgba(240,230,210,.7)', 0.8);
    [44, 62, 92, 104].forEach(function (x) { PE.ball(g, x, 69, 4, PINK); });
    PE.ham(g, 138, 84);
  }
  // l'heure du lieu et le soleil qu'il y fait (shared/sun.js) ; en partie accélérée, le jour commence à 8 h
  function localSky(m, now) {
    let lon = 0, lat = 45;
    if (m.port) { const p = WORLD.portById(m.port); lon = p.lon; lat = p.lat; }
    else if (m.trip) { const q = WORLD.pointAt(m.trip.pts, GAMELIB.progress(m.trip, now)); lon = ((LAND.lonOf(q[0]) + 180) % 360 + 360) % 360 - 180; lat = WORLD.LAT0 - q[1] / WORLD.H * (WORLD.LAT0 - WORLD.LAT1); }
    const fast = snap.dayMs < 86400000 ? (((now - snap.epoch) / snap.dayMs * 24 + 8) % 24 + 24) % 24 : undefined;
    return { hour: fast === undefined ? SUN.clock(now, m.port, lon) : fast, sky: SUN.sky(now, lat, lon, fast) };
  }
  // le temps qu'il fait là où est le navire : celui de sa route en mer, celui des routes voisines au port
  function localWx(m) {
    const tr = m.trip;
    if (tr) return { bft: GAMELIB.weatherFor(snap.seed, snap.day, tr.from, tr.to), fog: !!(tr.ev && tr.ev.id === 'brume') };
    return { bft: m.port ? GAMELIB.portWeather(snap.seed, snap.day, m.port) : 3, fog: false };
  }
  function wxText(w) { return (w.fog ? M('brume épaisse, ') : w.bft >= 10 ? M('tempête, ') : w.bft >= 8 ? M('gros temps, ') : w.bft >= 6 ? M('pluie, ') : '') + M('vent force ') + w.bft + ' (' + GAMELIB.bftName(w.bft) + ')'; }
  function hourText(m) { const k = Math.floor(localSky(m, localNow()).hour * 60 + 1e-6); return Math.floor(k / 60) + (I18N.lang === 'en' ? ':' : ' h ') + String(k % 60).padStart(2, '0'); }
  // la plaque sous le hublot : où l'on est, l'heure qu'il y est
  function drawPlate(m, sky) {
    const hr = hourText(m), html = '<b>' + (m.port ? esc(portName(m.port)) : M('En mer')) + '</b> <span>' + hr + ('</span>' + M(' heure locale') + '<i> · ') + SUN.phase(sky) + M(', force ') + localWx(m).bft + '</i>';
    if (html !== plateHtml) { plateHtml = html; $('hplate').innerHTML = html; const c = document.querySelector('#chalk h2 small'); if (c) c.textContent = hr; }
  }
  let plateHtml = '';
  function fmtInt(n) { return Math.round(n).toLocaleString(I18N.locale()); }
  function fmtDur(ms) {
    if (ms < 0) ms = 0;
    if (ms < 60000) return M('moins d\'1 min');
    const m = Math.round(ms / 60000);
    if (m < 60) return m + M(' min');
    const h = Math.floor(m / 60), mn = m % 60;
    if (h < 24) return h + M(' h') + (mn ? ' ' + String(mn).padStart(2, '0') : '');
    const j = Math.floor(h / 24);
    return j + M(' j ') + (h % 24) + M(' h');
  }
  function localNow() { return Date.now() + clockSkew; }
  // heure d'arrivée : un navire arrêté par une avarie la voit reculer minute après minute
  function etaOf(tr) { return tr.t1 + (tr.ev && tr.ev.stop ? Math.max(0, localNow() - tr.ev.at) : 0); }
  // jauge de laiton : ce qu'il y a en soute, et ce que demande la route (repère bleu)
  function gaugeHtml(s, need, port) {
    const lv = tank(s), n = Math.floor(need || 0), pct = Math.round(100 * lv / s.fuelCap);
    return '<div class="gauge"><canvas width="600" height="340" data-uid="' + s.uid + '" data-level="' + lv + '" data-cap="' + s.fuelCap + '" data-need="' + n + M('" role="img" aria-label="Jauge de carburant : ') + pct + ' %"></canvas>' +
      '<div class="gt"><b>' + fmtInt(lv) + '</b> / ' + fmtInt(s.fuelCap) + M(' unités') + (n ? '<span class="' + (n > lv ? 'out' : 'need') + ('">' + M('▲ jusqu\'à ')) + esc(portName(port)) + ' : ' + fmtInt(n) + (n > lv ? M(', il en manque ') + fmtInt(n - lv) : '') + '</span>' : '') + '</div></div>';
  }
  function drawGauges(el) {
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.querySelectorAll('.gauge canvas').forEach(function (c) { PE.Gauge.mount(c, still); });
  }
  function tankBar(s) { const p = Math.max(0, Math.min(100, 100 * tank(s) / s.fuelCap)); return '<i class="tank' + (p < 15 ? ' low' : '') + M('" role="img" aria-label="carburant à ') + Math.round(p) + ' %"><u style="width:' + p.toFixed(0) + '%"></u></i>'; }
  function tank(s) { return Math.floor(GAMELIB.tankOf(s, localNow())); }
  function me() { if (!snap) return null; for (const p of snap.players) if (p.id === myId) return p; return null; }
  function dayLeft() { if (!snap) return 0; const r = (localNow() - snap.epoch) % snap.dayMs; return snap.dayMs - (r < 0 ? r + snap.dayMs : r); }
  function effPanel(m) {
    if (!m) return 'crew';
    if (panel === 'office' || panel === 'ship' || panel === 'crew' || panel === 'today' || panel === 'settings') return panel;
    if (!m.ship) return 'ship';
    if (panel === 'hands' && m.ship) return 'hands';
    if (m.trip) return 'sea';
    if (panel === 'sea') return 'sail';
    return panel;
  }
  // panneau de la cabine quand on remonte à bord ; sans navire, il n'y a pas de cabine : la journée
  function aboard(m) { return !m || !m.ship ? 'today' : m.trip ? 'sail' : 'freight'; }
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 3200);
  }

  function setView(v) {
    view = v;
    document.querySelectorAll('.view').forEach(function (s) { s.classList.toggle('on', s.id === 'view-' + v); });
    syncTabs();
    if (v === 'map') { mapFocus = null; lastC = 0; centerMap(); }
  }
  // le dernier navire à avoir fait quelque chose ; à défaut, le navire actif
  function lastActor(m) { return (m.ships || []).reduce(function (a, s) { return s.actAt > (a ? a.actAt : 0) ? s : a; }, null) || m.ship || null; }
  function focusShip(m) { return (m.ships || []).find(function (s) { return s.uid === mapFocus; }) || lastActor(m); }
  // sur téléphone la carte est plus large que l'écran : elle s'ouvre sur le dernier navire à avoir agi
  function centerMap() {
    const w = $('mapwrap'), m = snap && me(); if (!m || w.scrollWidth <= w.clientWidth) return;
    const s = focusShip(m), tr = s && s.trip, port = WORLD.portById((s && s.port) || m.home);
    const x = tr ? ((WORLD.pointAt(tr.pts, GAMELIB.progress(tr, localNow()))[0] % WORLD.W) + WORLD.W) % WORLD.W : port ? port.x : WORLD.W / 2;
    w.scrollLeft = x / WORLD.W * w.scrollWidth - w.clientWidth / 2;
  }
  function syncTabs() {
    const tab = view === 'map' ? 'map' : panel === 'today' || panel === 'settings' ? panel : 'cabin';
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
    document.body.classList.toggle('tab-today', tab === 'today' || tab === 'settings');   // pleine page, sans la cabine
    // courtier et bureau : le capitaine est descendu à terre, la cabine disparaît
    const m = snap && me(), eff = m ? effPanel(m) : '', kind = eff === 'ship' ? 'broker' : eff === 'office' ? 'office' : '';
    document.body.classList.toggle('ashore', !!kind);
    document.body.classList.toggle('at-broker', kind === 'broker');
    // le bureau suit la réputation de la compagnie
    const rank = kind === 'office' ? PE.Offices.level(m.status) : 0, room = kind && kind + rank;
    if (kind && room !== roomKind) PE.Rooms.draw($('room'), kind, rank);
    if (kind) { roomKind = room; $('leave').textContent = m.ship ? M('◀ RETOUR À BORD') : M('◀ SORTIR'); }
  }

  function connect() {
    if (es) { es.close(); es = null; }
    journal = []; journalSeq = 0;   // la première vue du serveur apporte le journal entier
    // la session passe par un cookie HttpOnly posé à l'inscription : le jeton ne voyage plus dans l'URL
    es = new EventSource('/api/stream?salon=' + encodeURIComponent(salon));
    es.addEventListener('state', function (e) {
      try { snap = JSON.parse(e.data, I18N.revive); } catch (err) { return; }
      clockSkew = snap.now - Date.now();
      // le serveur n'envoie que les entrées de journal nouvelles : on les fusionne ici
      if (snap.log) {
        for (let i = 0; i < snap.log.length; i++) {
          const en = snap.log[i];
          if (en.id > journalSeq) { journal.push(en); journalSeq = en.id; }
        }
        const dawns = journal.filter(function (e) { return e.kind === 'dawn'; }), last = dawns[dawns.length - 1];
        journal = journal.filter(function (e) { return e.kind !== 'dawn' || e === last; }).slice(-240);
        snap.log = journal;
      }
      render();
    });
  }

  // la dernière vue reste sur l'appareil : au rechargement le jeu réapparaît aussitôt, le serveur la remplace ensuite
  function keepView() { if (snap && token && myId) ls('pe.view', JSON.stringify({ token: token, id: myId, lang: I18N.lang, skew: clockSkew, snap: snap, view: view, panel: panel, floor: brokerFloor, fortune: fortune, y: window.scrollY, top: $('paper').scrollTop })); }
  function restoreView() {
    try {
      const v = JSON.parse(ls('pe.view'));
      if (!v || v.token !== token || v.lang !== I18N.lang) return;
      myId = v.id; clockSkew = v.skew; snap = v.snap; journal = snap.log || [];
      panel = v.panel || panel; brokerFloor = v.floor || brokerFloor;
      fortune = v.fortune || null;   // la courbe est là tout de suite, sinon elle pousse la page en arrivant
      setView(v.view || 'port');
      render();
      $('paper').scrollTop = v.top || 0; window.scrollTo(0, v.y || 0);   // on revient là où l'on était
    } catch (e) { snap = null; document.body.classList.add('booting'); }   // vue d'une ancienne version : on attend le serveur
  }
  function showJoin() { document.body.classList.remove('booting'); $('join').className = ''; }

  const readJson = function (r) { return r.text().then(function (t) { return JSON.parse(t, I18N.revive); }); };
  function doJoin(name, room, pace, cb) {
    const company = $('j-company').value.trim(), home = $('j-home').value || 'hambourg';
    const diff = $('j-diff') ? $('j-diff').value : 'expert', minutes = $('j-duree') ? Number($('j-duree').value) || 0 : 0;
    fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ salon: room, name: name, company: company, home: home, token: token, pace: pace, diff: diff, minutes: minutes }) })
      .then(readJson)
      .then(function (out) {
        if (!out.ok) { $('j-msg').textContent = out.error || M('Impossible de rejoindre.'); if (cb) cb(false); return; }
        myId = out.id; token = out.token; salon = room; myName = name;
        ls('pe.token', token); ls('pe.name', name); ls('pe.salon', salon); ls('pe.pace', pace); ls('pe.company', company); ls('pe.home', home); ls('pe.diff', diff);
        $('join').classList.add('off');
        connect(); resumeNotif();
        if (cb) cb(true);
      })
      .catch(function () { $('j-msg').textContent = M('Serveur injoignable.'); if (cb) cb(null); });   // null : pas de réponse, false : refus
  }

  function act(type, data, cb) {
    if (!token) return;
    const body = Object.assign({ salon: salon, token: token, type: type }, data || {});
    fetch('/api/act', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(readJson)
      .then(function (out) { if (!out.ok) toast(out.error || 'Impossible.'); if (cb) cb(out); })
      .catch(function () { toast(M('Connexion perdue.')); });
  }

  // ---------- rendu
  function render() {
    if (!snap) return;
    const m = me();
    document.body.classList.remove('booting');
    watchShip(m);
    renderHud(m);
    renderChalk(m);
    renderMeteo(m);
    renderFleet(m);
    renderCrewLine(m);
    renderFinal();
    renderClipboard(m);
    syncTabs();
    renderBadge(m);
    renderPaper(m);
    renderMapInfo(m);
    checkSigned();
  }

  // le navire choisi vient de partir ou d'arriver : on le dit, et on passe à la suite
  let watched = null;
  function watchShip(m) {
    const s = m && m.ship, before = watched;
    watched = s ? { uid: s.uid, to: s.trip ? s.trip.to : null } : null;
    if (!s || !before || before.uid !== s.uid || !before.to === !s.trip) return;
    if (s.trip) {
      if (s.agent) return;
      $('bravo-cv').hidden = true;
      showPopup(M('CAP SUR ') + portName(s.trip.to).toUpperCase() + M(' !§titre'), s.name + M(' a pris la mer. Arrivée dans ') + fmtDur(etaOf(s.trip) - localNow()) + '.', M('Rien à faire d\'ici là : tu peux fermer le jeu, le navire continue sa route.'), M('BON VENT'), function () { window.scrollTo(0, 0); });
    } else if (s.port === before.to) {
      if (panel === 'sail' || panel === 'sea') panel = 'freight';
      $('bravo-cv').hidden = true;
      showPopup(M('ARRIVÉ À ') + portName(s.port).toUpperCase() + M(' !§titre'), s.unload ? M('Déchargement : encore ') + fmtDur(s.unload.until - localNow()) + M(', puis ') + fmtInt(s.unload.total) + M(' pièces.') : s.name + M(' est à quai.'), M('Tu peux déjà choisir la cargaison suivante.'), M('CHOISIR LA PROCHAINE CARGAISON'), function () { goPanel('freight'); });
    }
  }

  // bande de la flotte : un bouton par navire, le navire actif est étoilé
  function renderFleet(m) {
    const el = $('fleet'); if (!el) return;
    if (!m || !m.ships || !m.ships.length) { if (el.innerHTML !== '') el.innerHTML = ''; el._sig = ''; return; }
    const sig = m.ships.map(function (s, i) {
      return [i, s.uid, s.name, s.cond, tank(s), s.laidUp ? 1 : 0, s.port || '', quayTxt(s),
        s.trip ? Math.floor(10 * GAMELIB.progress(s.trip, localNow())) + s.trip.to : '',
        s.contract ? 'c' : '', s.time ? 't' + s.time.left : '', m.active === i ? 1 : 0].join('|');
    }).join(';');
    if (el._sig === sig) return;
    if (document.activeElement && document.activeElement.parentNode && el.contains(document.activeElement)) return;
    el._sig = sig;
    const opts = [];
    let h = '';
    m.ships.forEach(function (s, i) {
      const where = s.trip ? (s.trip.enter ? M('devant le port de ') + portName(s.trip.to) : M('en mer → ') + portName(s.trip.to) + ' (' + Math.round(GAMELIB.progress(s.trip, localNow()) * 100) + ' %)') : (s.laidUp ? M('au repos§navire') : quayTxt(s) || M('à quai')) + ' · ' + portName(s.port);
      opts.push('<option value="' + i + '"' + (m.active === i ? ' selected' : '') + '>' + esc(s.name) + ' — ' + esc(where) + ' · ' + M('état ') + s.cond + ' %</option>');
      if (m.active === i) h = '<b><span>' + esc(s.name) + '</span><em>' + M('état ') + s.cond + ' %</em></b><i>' + esc(s.model.toLowerCase()) + ' · ' + esc(where) + '</i>' + tankBar(s);
    });
    // un seul navire : un titre ; plusieurs : une liste déroulante qui montre celui qu'on commande
    h = m.ships.length > 1
      ? '<label class="ship pick">' + h + '<u>' + M('Changer de navire') + ' (' + m.ships.length + ') ▾</u><select aria-label="' + M('Choisir ce navire') + '">' + opts.join('') + '</select></label>'
      : '<div class="ship">' + h + '</div>';
    el.innerHTML = h;
  }

  // sous la flotte : l'équipage du navire choisi, un toucher ouvre sa fiche
  function moodOf(s) { return s.morale >= 80 ? M('content') : s.morale >= GAMELIB.MORALE_LOW ? M('calme§équipage') : M('mécontent'); }
  function renderCrewLine(m) {
    const el = $('crewline'), s = m && m.ship;
    document.body.setAttribute('data-ship', s ? s.id : '');   // chaque type de navire a sa cabine
    el.hidden = !s; if (!s) return;
    const html = s.laidUp ? '<span>' + M('Équipage débarqué') + '</span><i>' + M('Gérer') + ' ›</i>'
      : '<span>' + M('Équipage') + ' : <b>' + moodOf(s) + '</b> · ' + s.morale + '/100 · ' + PAYS.find(function (p) { return p[0] === s.pay; })[1].toLowerCase() + '</span><i>' + M('Gérer') + ' ›</i>';
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
    el.classList.toggle('low', !s.laidUp && s.morale < GAMELIB.MORALE_LOW);
  }
  const WORRIES = { rats: M('Des rats à bord'), hull: M('Coque en mauvais état (sous 60 %)'), long: M('Longue traversée'), gale: M('Gros temps'), broke: M('Caisse presque vide') };
  function paperHands(m) {
    const s = m.ship;
    let h = '<h2>' + M('Équipage') + ' — ' + esc(s.name) + '</h2>';
    if (s.laidUp) return h + '<div class="note">' + M('Navire au repos : l\'équipage est rentré chez lui et ne coûte rien. Remets le navire en service pour en retrouver un.') + '</div>';
    h += '<div class="moral' + (s.morale < GAMELIB.MORALE_LOW ? ' low' : '') + '"><i style="width:' + s.morale + '%"></i></div>' +
      '<div class="note"><b>' + moodOf(s) + '</b> · ' + M('moral ') + s.morale + M(' sur 100') + ' · ' + M('salaires : ') + fmtInt(s.wages) + M(' pièces par jour') + '</div><h3>' + M('Paie') + '</h3>';
    PAYS.forEach(function (p) {
      const cur = p[0] === s.pay;
      h += lineHtml(p[1], cur ? '<span class="tag prod">' + M('actuelle') + '</span>' : '', M('moral visé : ') + GAMELIB.PAY[p[0]].morale, fmtInt(Math.round(GAMELIB.WAGES[s.id] * GAMELIB.PAY[p[0]].k)), '',
        cur ? '' : '<button class="go" data-act="wages" data-uid="' + s.uid + '" data-level="' + p[0] + '">' + M('Choisir') + '</button>');
    });
    h += '<h3>' + M('Ce qui pèse sur le moral') + '</h3>';
    const w = s.worries || [];
    h += w.length ? w.map(function (x) { return lineHtml(WORRIES[x[0]], '', '', '−' + x[1], 'high', ''); }).join('') : '<div class="note">' + M('Rien à signaler.') + '</div>';
    return h + '<div class="note">' + M('Le moral bouge jour après jour. Bas, il amène bagarres, désertions à l\'escale et grève en mer. Haut, le navire s\'use moins et tombe moins en panne.') + '</div>';
  }

  // classement final quand le temps de la partie est écoulé
  function renderFinal() {
    const el = $('final'); if (!el) return;
    const on = !!(snap && snap.over);
    if (el._on === on) return; el._on = on;
    el.classList.toggle('on', on);
    if (!on) return;
    let h = '';
    (snap.ranking || []).forEach(function (q, i) {
      h += '<div class="fl"><b>' + (i + 1) + '.</b><span class="dot" style="background:' + q.color + '"></span><div class="fn"><b>' + esc(q.company) + ' — ' + esc(q.name) + (q.id === myId ? M(' (toi)') : '') + ('</b><span>' + M('ports desservis ')) + q.ports + M(' · accostés sans remorqueurs ') + q.mastered + M(' · fortune ') + fmtInt(q.assets) + '</span></div><div class="fp">' + q.status + '</div></div>';
    });
    $('final-list').innerHTML = h || ('<div class="note">' + M('Aucun capitaine.') + '</div>');
  }

  // à quai : ce que font les dockers, et pour combien de temps encore
  function quayTxt(s) {
    const now = localNow();
    if (s.yard && now < s.yard.until) return M('en réparation encore ') + fmtDur(s.yard.until - now);
    if (s.bunker && now < s.bunker.until) return M('fait le plein, encore ') + fmtDur(s.bunker.until - now);
    if (s.unload && now < s.unload.until) return M('décharge encore ') + fmtDur(s.unload.until - now);
    if (s.load && now >= s.load.t0 && now < s.load.until) return M('charge encore ') + fmtDur(s.load.until - now);
    return '';
  }
  function quayBusy(s) { return !s.trip && GAMELIB.quayUntil(s) > localNow(); }
  // navires prêts à partir
  function canLeave(s) { return !s.trip && !quayBusy(s) && !s.laidUp && !(s.quarantine && s.quarantine.until > snap.day); }
  function fleetHud(m) {
    if (!m.ships.length) return '';
    const ready = m.ships.filter(canLeave).length, sea = m.ships.filter(function (s) { return s.trip; }).length;
    if (m.ships.length === 1) return '<span class="hs">' + (sea ? (M('navire ') + '<b>' + M('en mer') + '</b>') : ready ? (M('départ ') + '<b>' + M('possible') + '</b>') : (M('navire ') + '<b>' + M('à quai') + '</b>')) + '</span>';
    return ('<span class="hs">' + M('prêts à partir ') + '<b>') + ready + '/' + m.ships.length + '</b>' + (sea ? (M(' · en mer ') + '<b>') + sea + '</b>' : '') + '</span>';
  }
  function renderHud(m) {
    if (!m) { $('hud').innerHTML = '<span>…</span>'; return; }
    let h = ('<span>' + M('Jour ') + '<b>') + snap.day + ('</b>' + M(' — encore ')) + fmtDur(dayLeft()) + '</span>' + fleetHud(m) +
      '<span><b>' + fmtInt(m.money) + ('</b>' + M(' pièces') + '</span>');
    if (m.ship) h += '<span class="hs">' + esc(m.ship.name) + (m.ships.length > 1 ? ' (' + (m.active + 1) + '/' + m.ships.length + ')' : '') + (M(' · état ') + '<b>') + m.ship.cond + (' %</b>' + M(' · carburant ')) + tankBar(m.ship) + ' <b class="tn">' + tank(m.ship) + '</b>' + (m.ship.laidUp ? (' · <b>' + M('au repos') + '</b>') : '') + '</span>';
    else h += ('<span>' + M('sans navire') + '</span>');
    if (snap.endAt) h += ('<span>' + M('temps ') + '<b>') + fmtDur(snap.endAt - localNow()) + '</b></span>';
    if (m.debt > 0) h += ('<span>' + M('dette ') + '<b>') + fmtInt(m.debt) + '</b></span>';
    h += ('<span>' + M('réputation ') + '<b>') + m.status + '</b></span>';
    $('hud').innerHTML = h;
  }

  // le télex de la radio (on est dans les années 80) : de quoi voir venir, le temps sur cinq jours puis ce qui attend le navire
  // au port, le temps sur place (ou sur la route du fret signé) ; en mer, celui de la traversée
  function renderMeteo(m) {
    const el = $('meteo'), tr = m && m.trip, to = tr ? tr.to : m && m.contract && m.contract.to;
    el.hidden = !(m && (tr || m.port)); if (el.hidden) return;
    const at = function (d) { return tr ? GAMELIB.weatherFor(snap.seed, d, tr.from, tr.to) : to ? GAMELIB.weatherFor(snap.seed, d, m.port, to) : GAMELIB.portWeather(snap.seed, d, m.port); };
    const now = localNow(), eta = tr ? etaOf(tr) : 0, arrives = tr && eta > now ? (eta < now + dayLeft() ? 0 : 1 + Math.floor((eta - now - dayLeft()) / snap.dayMs)) : -1;
    const date = function (t) { return new Date(t - clockSkew); };   // à l'heure de l'appareil
    let worst = 0, rows = '';
    for (let i = 0; i < 5; i++) {
      const b = at(snap.day + i); worst = Math.max(worst, b);
      const d = date(now + i * snap.dayMs);
      const name = i === 0 ? M('Auj.') : i === 1 ? M('Demain') : d.toLocaleDateString(I18N.locale(), { weekday: 'short' }).replace('.', '') + ' ' + d.getDate();
      rows += '<li' + (b >= 8 ? ' class="bad"' : '') + '><time>' + name + '</time><span>F' + b + ' ' + GAMELIB.bftName(b) + (i === arrives ? ' &lt;&lt; ' + M('arrivée') : '') + '</span></li>';
    }
    const html = '<h3>' + M('Télex radio · météo marine') + '</h3><p>' + (to ? M('Route : ') + esc(portName(to)) : M('Port : ') + esc(portName(m.port))) + (localWx(m).fog ? ' · ' + M('brume épaisse') : '') + '</p><ul>' + rows + '</ul>' +
      (worst >= 8 ? '<p class="bad">' + M('Avis de gros temps. En mer, réduire l\'allure.') + '</p>' : '') + agendaHtml(m) + '<p class="end">= NNNN =</p>';
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
  }
  function agendaHtml(m) {
    const s = m.ship, now = localNow(), list = [];
    const add = function (t, text) { if (t > now) list.push([t, text]); };
    if (s) {
      const c = m.contract;
      if (s.unload) add(s.unload.until, M('Cargaison déchargée : +') + fmtInt(s.unload.total) + M(' pièces'));
      if (s.load) add(s.load.until, M('Cale pleine'));
      if (s.bunker) add(s.bunker.until, M('Plein terminé'));
      if (s.yard) add(s.yard.until, M('Réparation terminée'));
      if (s.trip) add(etaOf(s.trip), M('Arrivée à ') + esc(portName(s.trip.to)) + (c ? M(', puis déchargement (') + fmtInt(c.total) + M(' pièces)') : ''));
      else if (c && quayBusy(s)) add(GAMELIB.quayUntil(s), M('Départ possible pour ') + esc(portName(c.to)));
      if (s.quarantine && s.quarantine.until > snap.day) add(now + dayLeft() + (s.quarantine.until - snap.day - 1) * snap.dayMs, M('Fin de la quarantaine'));
      if (c && c.due) add(c.due, M('Date limite de livraison'));
    }
    add(now + dayLeft(), M('Nouvelles cargaisons, nouveaux télégrammes'));
    const when = function (t) {
      const d = new Date(t - clockSkew), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now - clockSkew).setHours(0, 0, 0, 0)) / 86400000);
      return (days === 0 ? '' : days === 1 ? M('demain ') : d.toLocaleDateString(I18N.locale(), { weekday: 'short' }) + ' ') + d.toLocaleTimeString(I18N.locale(), { hour: '2-digit', minute: '2-digit' });
    };
    return '<h3>' + M('À venir') + '</h3><ul>' + list.sort(function (x, y) { return x[0] - y[0]; }).map(function (e) { return '<li><time>' + when(e[0]) + '</time><span>' + e[1] + '</span></li>'; }).join('') + '</ul>';
  }

  function renderChalk(m) {
    const el = $('chalk');
    if (!m) { el.innerHTML = ''; return; }
    let h = '';
    if (m.port) {
      const pt = WORLD.portById(m.port);
      h += '<h2>' + esc(pt.name) + ' <small>' + hourText(m) + '</small></h2>' +
        ('<div class="dim">' + M('Temps au port : ')) + wxText(localWx(m)) + '</div>' +
        ('<div class="dim">' + M('Compagnie : ')) + esc(m.company) + M(' · port d\'attache : ') + esc(portName(m.home)) + (m.home !== m.port ? M(' (ici : ×') + I18N.dec((GAMELIB.flagFactor(m.port) || 1).toFixed(2)) + ')' : '') + '</div>';
      if (!m.ship) {
        h += ('<div class="news">' + M('Pas encore de navire : touche NAVIRES pour en acheter un.') + '</div>');
      } else {
        const n = GAMELIB.offersFor(snap.seed, snap.day, m.port).length;
        h += ('<div class="dim">' + M('Cargaisons du jour : ')) + n + M(' offre') + (n > 1 ? 's' : '') + (M(' vers les ports voisins') + '</div>') +
          ('<div class="dim">' + M('Carburant ici : ')) + m.fuelPrice + M(' pièces l\'unité · coûts du navire : ') + fmtInt(m.ship.opex) + (M(' pièces/jour') + '</div>');
        if (m.ship.laidUp) h += ('<div class="news">' + M('Navire au repos : touche CARGAISONS pour le remettre en service.') + '</div>');
        if (m.ship.time) h += ('<div class="news">' + M('Navire loué : ')) + m.ship.time.rate + M(' pièces/t/jour · ') + m.ship.time.left + M(' jour') + (m.ship.time.left > 1 ? 's' : '') + M(' restant') + (m.ship.time.left > 1 && I18N.lang !== 'en' ? 's' : '') + ' · ' + fmtInt(m.ship.time.paid) + (M(' pièces acquis') + '</div>');
        if (m.contract) h += ('<div class="news">' + M('Cargaison choisie : ')) + m.contract.qty + M(' t ') + GAMELIB.ofGood(m.contract.good) + M(' pour ') + esc(portName(m.contract.to)) + M(' — payé ') + fmtInt(m.contract.total) + M(' pièces') + dueText(m.contract) + '</div>';
      }
      h +=         ('<div class="dim">' + M('Ports desservis : ')) + m.ports + M(' · fortune : ') + fmtInt(m.assets) + (M(' pièces') + '</div>');
    } else if (m.trip) {
      const tr = m.trip, now = localNow(), u = GAMELIB.progress(tr, now);
      h += ('<h2>' + M('En mer ') + '<small>') + hourText(m) + '</small></h2>' +
        ('<div>' + M('Cap sur ')) + esc(portName(tr.to)) + '</div>' +
        ('<div class="dim">' + M('Temps : ')) + wxText(localWx(m)) + '</div>' +
        '<div class="bar"><i style="width:' + Math.round(u * 100) + '%"></i></div>' +
        ('<div class="dim">' + M('Parti de ')) + esc(portName(tr.from)) + M(' · arrivée dans ') + fmtDur(etaOf(tr) - localNow()) + '</div>' +
        (tr.plan && tr.plan.knots ? ('<div class="dim">' + M('Vitesse : ')) + I18N.dec(tr.plan.knots) + M(' nœuds · ') + fmtInt(Math.round(tr.plan.nm * (1 - u))) + (M(' milles à faire') + '</div>') : '') +
        (tr.plan && tr.plan.event === 'naufrage' && tr.told && !tr.rescueDone ? ('<div class="news">' + M('Un naufragé dérive sur un radeau près du navire : tu peux aller le chercher.') + '</div>') : '') +
        (tr.ice && tr.told && !tr.ice.done ? ('<div class="news">' + M('Des icebergs barrent la route : pilote toi-même ou paie des remorqueurs.') + '</div>') : '') +
        (tr.shoal && tr.told && !tr.shoal.done ? ('<div class="news">' + M('Des bancs de sable barrent la route : pilote toi-même ou paie des remorqueurs.') + '</div>') : '') +
        (m.contract ? ('<div class="dim">' + M('À bord : ')) + m.contract.qty + M(' t ') + GAMELIB.ofGood(m.contract.good) + ' → ' + esc(portName(m.contract.to)) + M(' (payé ') + fmtInt(m.contract.total) + dueText(m.contract, true) + ')</div>' : ('<div class="dim">' + M('Sans cargaison') + '</div>')) +
        (m.ship && m.ship.time ? ('<div class="news">' + M('Navire loué : ')) + m.ship.time.rate + M(' pièces/t/jour sur ') + m.cap + M(' t · ') + m.ship.time.left + (M(' jour(s) restant(s)') + '</div>') : '');
    }
    el.innerHTML = h;
  }

  function renderClipboard(m) {
    const eff = effPanel(m), atSea = !!(m && m.trip), noShip = !(m && m.ship);
    document.querySelectorAll('.clipboard .order').forEach(function (b) {
      const p = b.getAttribute('data-panel');
      let active;
      if (p === 'sail') active = eff === 'sail' || eff === 'sea';
      else active = eff === p;
      b.classList.toggle('on', active);
      let dis = false;
      if (atSea) dis = p !== 'today' && p !== 'crew' && p !== 'hands' && p !== 'sail' && p !== 'office' && p !== 'ship';
      else if (noShip) dis = p !== 'today' && p !== 'ship' && p !== 'crew' && p !== 'office';
      // un ordre sans objet disparaît ; celui qu'on est en train de lire reste
      const sh = m && m.ship;
      if (sh && !active) {
        if (p === 'repair' && sh.cond >= 100 && !sh.rats && !sh.yard) dis = true;
        if (p === 'fuel' && !sh.bunker && sh.fuelCap - fuelLater(sh) < 1) dis = true;
      }
      // en mer, l'onglet Cabine montre déjà la traversée : « Appareiller » n'a plus d'objet ; de même devant l'écran du départ
      const leaving = !!(m && m.ship && pendingSail && pendingSail.out && pendingSail.uid === m.ship.uid);
      // sans fret signé, pas d'ordre de départ : on choisit d'abord sa cargaison (le départ à vide est au bas de la fiche Fret)
      const loaded = !!(m && (m.contract || (sh && sh.time)));
      b.hidden = dis || (p === 'sail' && (atSea || !loaded || (leaving && active)));
    });
    // tant que les dockers travaillent, le bouton annonce l'attente au lieu d'inviter à partir
    const wait = m && m.ship && !atSea && quayBusy(m.ship) ? GAMELIB.quayUntil(m.ship) - localNow() : 0, sail = $('ord-sail');
    const label = wait > 0 ? M('DÉPART DANS ') + fmtDur(wait) : m && m.ship && m.ship.time ? M('CHOISIR LA DESTINATION') : M('PARTIR'), span = sail.querySelector('span');
    sail.classList.toggle('wait', wait > 0); if (span.textContent !== label) span.textContent = label;
    const route = $('ohead-route'); if (route) route.hidden = $('ord-sail').hidden;
  }

  // ---------- la journée : ce qui presse, ce qui est fait, et les occasions du jour
  function todoList(m) {
    const out = [], D = GAMELIB.DIFFS[snap.diff] || GAMELIB.DIFFS.expert;
    const add = function (state, title, sub, i, panelId, label) { out.push({ state: state, title: title, sub: sub, i: i, panel: panelId, label: label }); };
    if (!m.ships.length && m.bust) { add('urgent', M('La compagnie est ruinée'), M('Plus de navire, plus de crédit. Dépose le bilan pour repartir.'), -1, 'office', M('Bureau')); return out; }
    if (!m.ships.length) { add('urgent', m.wrecks.length || m.stats && m.stats.trips ? M('Racheter un navire') : M('Acheter ton premier navire'), M('Sans navire, tu ne peux rien transporter ni rien gagner.'), -1, 'ship', M('Navires')); return out; }
    if (m.bust) add('todo', M('La compagnie est insolvable'), M('Les dettes dépassent la flotte. Le bureau peut déposer le bilan.'), -1, 'office', M('Bureau'));
    m.ships.forEach(function (s, i) {
      const who = s.name;
      const tr = s.trip;
      if (tr) {
        if (tr.enter) { add('urgent', who + M(' attend devant ') + portName(tr.to), M('Gare-le à quai toi-même (+1 de réputation la première fois). Sinon des remorqueurs payants le feront dans ') + fmtDur(tr.enter.started + Math.max(60000, Math.min(86400000, snap.dayMs)) - localNow()) + '.', i, 'sea', M('Entrer au port'));
          // une traversée courte finit souvent avant ta visite : ces manœuvres restent à faire devant le port
          if ((tr.ice && !tr.ice.done) || (tr.shoal && !tr.shoal.done)) add('todo', who + (tr.ice && !tr.ice.done ? M(' : des icebergs avant le port') : M(' : des bancs de sable avant le port')), M('Avant d\'entrer au port : piloter toi-même est gratuit ; sinon ') + fmtInt(GAMELIB.TUG_FEE) + M(' pièces de remorqueurs.'), i, 'sea', M('Piloter'));
          if (tr.plan && tr.plan.event === 'naufrage' && !tr.rescueDone) add('todo', who + M(' : un naufragé en vue'), M('À repêcher avant d\'entrer au port.'), i, 'sea', M('Secourir'));
          return; }
        if (tr.ev) { const d = ALEAS.describe(tr.ev); add('urgent', who + ' : ' + d.title.charAt(0).toLowerCase() + d.title.slice(1), M('Décide avant ') + fmtDur(tr.ev.until - localNow()) + M(', sinon ton second décide à ta place.'), i, 'sea', M('Décider')); }
        if (s.fuel < -0.5 && !(tr.ev && tr.ev.id === 'sec')) add('urgent', who + M(' va tomber en panne sèche'), M('Il manquera ') + Math.ceil(-s.fuel) + M(' unités. Ralentis pour en économiser.'), i, 'sea', M('Vitesse'));
        const danger = tr.told && ((tr.ice && !tr.ice.done) || (tr.shoal && !tr.shoal.done));
        if (danger) add('urgent', who + (tr.ice && !tr.ice.done ? M(' : des icebergs') : M(' : des bancs de sable')), M('Pilote toi-même, sinon des remorqueurs payants s\'en chargeront à l\'arrivée.'), i, 'sea', M('Voir'));
        if (tr.told && tr.plan && tr.plan.event === 'naufrage' && !tr.rescueDone) add('todo', who + M(' : un naufragé en vue'), M('Une seule tentative pour le repêcher.'), i, 'sea', M('Secourir'));
        if (s.contract && s.contract.due && tr.t1 > s.contract.due) { add('todo', who + M(' sera en retard à ') + portName(tr.to), lateText(s.contract, tr.t1) + M('. Force la machine ?'), i, 'sea', M('Vitesse')); return; }
        if (tr.ev && tr.ev.stop) return;   // arrêté : la décision est déjà dans la liste
        add('done', who + M(' fait route vers ') + portName(tr.to), M('Arrivée dans ') + fmtDur(etaOf(tr) - localNow()) + '.', i, 'sea', M('Voir'));
        return;
      }
      if (s.quarantine) { add('done', who + M(' est en quarantaine à ') + portName(s.port), M('Rien à faire avant le jour ') + s.quarantine.until + '.', i, 'sail', M('Voir')); return; }
      if (s.laidUp) { add('done', who + M(' est au repos à ') + portName(s.port), M('Frais réduits.'), i, 'sail', M('Remettre en service')); return; }
      if (s.yard) { /* déjà au chantier */ }
      else if (s.rats) add('urgent', who + M(' : des rats dans la cale'), M('Une réparation les chasse.'), i, 'repair', M('Réparer'));
      else if (s.cond < ALEAS.SEAWORTHY) add('urgent', who + M(' est inapte à la mer (') + s.cond + ' %)', M('Sous ') + ALEAS.SEAWORTHY + M(' %, la coque peut s\'ouvrir et le navire couler.'), i, 'repair', M('Réparer'));
      else if (s.cond < 60) add('todo', who + M(' est fatigué (') + s.cond + ' %)', M('Sous 60 %, les rats s\'invitent.'), i, 'repair', M('Réparer'));
      if (s.fuel < s.conso * 2 && !tr && !s.bunker) add('urgent', who + M(' : presque plus de carburant'), Math.floor(s.fuel) + M(' unités sur ') + s.fuelCap + '.', i, 'fuel', M('Faire le plein'));
      if (s.stuck) { if (s.stuck.k !== 'repair') add('todo', who + M(' : l\'agent est bloqué'), s.stuck.text, i, s.stuck.k === 'fuel' ? 'fuel' : 'freight', s.stuck.k === 'fuel' ? M('Faire le plein') : M('Cargaisons')); return; }
      if (s.agent && !quayBusy(s) && !s.time) { add('done', who + M(' est confié à ton agent à ') + portName(s.port), s.contract && s.contract.agent ? M('Départ imminent pour ') + portName(s.contract.to) + '.' : M('Il prend la main dans ') + fmtDur(Math.max(0, s.agentAt - localNow())) + M(', sauf si tu décides avant.'), i, s.contract ? 'sail' : 'freight', s.contract ? M('Partir') : M('Cargaisons')); return; }
      if (s.contract && quayBusy(s)) add('done', who + M(' est occupé à quai à ') + portName(s.port), M('Départ possible dans ') + fmtDur(GAMELIB.quayUntil(s) - localNow()) + M(', pour ') + portName(s.contract.to) + '.', i, 'sail', M('Voir'));
      else if (quayBusy(s) && !s.unload) add('done', who + M(' : travaux à quai, à ') + portName(s.port), M('Fini dans ') + fmtDur(GAMELIB.quayUntil(s) - localNow()) + '.', i, 'freight', M('Cargaisons'));
      else if (quayBusy(s)) add('todo', who + M(' décharge à ') + portName(s.port), M('Fini dans ') + fmtDur(s.unload.until - localNow()) + ', ' + fmtInt(s.unload.total) + M(' pièces à la clé. ') + (s.time ? '' : M('Choisis déjà la cargaison suivante : elle sera chargée aussitôt.')), i, s.time ? 'sail' : 'freight', s.time ? M('Voir') : M('Cargaisons'));
      else if (s.contract) add('todo', who + M(' : prêt à partir pour ') + portName(s.contract.to), s.contract.qty + M(' t à bord, payé ') + fmtInt(s.contract.total) + M(' pièces') + dueText(s.contract) + '.', i, 'sail', M('Partir'));
      else add('todo', who + M(' attend tes ordres à ') + portName(s.port), s.time ? M('Navire loué : choisis où aller. Un jour à quai n\'est pas payé.') : M('Choisis une cargaison, puis pars la livrer.'), i, s.time ? 'sail' : 'freight', s.time ? M('Partir') : M('Cargaisons'));
    });
    m.ships.forEach(function (s, i) { if (s.morale < GAMELIB.MORALE_LOW) add('todo', s.name + M(' : l\'équipage gronde'), M('Moral ') + s.morale + M(' sur 100. Désertions, bagarres et grève guettent.'), i, 'hands', M('Équipage')); });
    const age = m.lastOfficeAge || 0;
    if (age > (D.theftDays - 1) * snap.dayMs) add(age > D.theftDays * snap.dayMs ? 'urgent' : 'todo', M('Vérifier les comptes'), M('Sans contrôle, la caisse est pillée.'), -1, 'office', M('Bureau'));
    return out;
  }
  // le navire a quitté le port (ou la mer) : on ne peut plus répondre, le télégramme disparaît
  function teleGone(m, it) { const s = m.ships.find(function (x) { return x.uid === it.uid; }); return !s || (it.port ? !!s.trip || s.port !== it.port : !s.trip); }
  function teleShip(m, it) { return m.ships.find(function (x) { return x.uid === it.uid; }); }
  // ce qui peut encore servir, adapté à la route du navire
  function liveTele(m) {
    return (m.daily || []).filter(function (d) { return d.done || (!teleGone(m, d) && !window.DAILY.moot(d, teleShip(m, d))); })
      .map(function (d) { return d.done ? d : window.DAILY.fit(d, teleShip(m, d)); });
  }
  function teleWhy(m, it) { return window.DAILY.blocker(it, teleShip(m, it), m.money); }
  function openTele(m) { return liveTele(m).filter(function (d) { return !d.done && !teleWhy(m, d); }); }
  function renderBadge(m) {
    const el = $('badge'); if (!el) return;
    const n = m ? todoList(m).filter(function (t) { return t.state !== 'done'; }).length + openTele(m).length : 0;
    el.textContent = n ? String(n) : '';
  }
  // ---------- notifications du téléphone
  const NOTIF = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let notif = 'off';                         // off | on | wait
  function pushPost(data) { return fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ salon: salon, token: token }, data)) }).then(readJson); }
  function setNotif(v) { notif = v; paperSig = ''; render(); }
  function pushSubscribe() {
    return Promise.all([navigator.serviceWorker.ready, fetch('/api/push').then(readJson)]).then(function (x) {
      const key = Uint8Array.from(atob(x[1].key.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); });
      return x[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }).then(function (sub) { return pushPost({ sub: Object.assign(sub.toJSON(), { lang: I18N.lang }) }); }).then(function (out) { if (!out.ok) throw new Error(out.error); setNotif('on'); });
  }
  function toggleNotif() {
    if (notif === 'on') {
      ls('pe.notif', ''); setNotif('off');
      navigator.serviceWorker.ready.then(function (r) { return r.pushManager.getSubscription(); }).then(function (sub) { if (sub) { pushPost({ off: sub.endpoint }); return sub.unsubscribe(); } }).catch(function () {});
      return;
    }
    setNotif('wait');
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { setNotif('off'); toast(M('Notifications refusées : autorise-les dans les réglages du navigateur.')); return; }
      return pushSubscribe().then(function () { ls('pe.notif', '1'); toast(M('Entendu : tu seras prévenu.')); });
    }).catch(function () { setNotif('off'); toast(M('Les notifications n\'ont pas pu être activées.')); });
  }
  // à chaque retour, l'abonnement est confirmé auprès du serveur
  function resumeNotif() { if (NOTIF && ls('pe.notif') && Notification.permission === 'granted') pushSubscribe().catch(function () {}); }
  function notifHtml() {
    if (!NOTIF) return /iPhone|iPad/.test(navigator.userAgent) ? ('<h3>' + M('Notifications') + '</h3><div class="note">' + M('Sur iPhone, ajoute d\'abord le jeu à l\'écran d\'accueil (Partager → Sur l\'écran d\'accueil), puis ouvre-le de là.') + '</div>') : '';
    return ('<h3>' + M('Notifications') + '</h3><div class="todo"><div class="lt"><span class="ls">' + M('Imprévus à bord, navire devant le port, glaces en vue, navires prêts à partir. Rien la nuit.') + '</span></div><button class="') + (notif === 'on' ? '' : 'go') + '" data-notif="1"' + (notif === 'wait' ? ' disabled' : '') + '>' + (notif === 'on' ? M('Arrêter') : M('Me prévenir')) + '</button></div>';
  }

  // le calendrier du bord a quarante ans de retard : on navigue dans les années 80
  function yearText() { if (snap.dayMs !== 86400000) return ''; const d = new Date(localNow()); return ' <small>' + d.toLocaleDateString(I18N.locale(), { day: 'numeric', month: 'long' }) + ' ' + (d.getFullYear() - 40) + '</small>'; }
  function paperToday(m) {
    const todos = todoList(m), rank = { urgent: 0, todo: 1, done: 2 }, mark = { urgent: '!', todo: '○', done: '✓' };
    todos.sort(function (a, b) { return rank[a.state] - rank[b.state]; });
    let h = ('<h2>' + M('Jour ')) + snap.day + yearText() + ('</h2><div class="note">' + M('Nouvelles cargaisons et nouveaux télégrammes dans ')) + fmtDur(dayLeft()) + '.</div>';
    h += ('<h3>' + M('À bord et au bureau') + '</h3>');
    todos.forEach(function (t) {
      h += '<div class="todo ' + t.state + '"><span class="mk">' + mark[t.state] + '</span><div class="lt"><span class="ln">' + esc(t.title) + '</span><span class="ls">' + esc(t.sub) + '</span></div>' +
        '<button class="' + (t.state === 'done' ? '' : 'go') + '" data-todo="' + t.panel + '" data-i="' + t.i + '">' + t.label + '</button></div>';
    });
    if (todos.every(function (t) { return t.state === 'done'; })) h += ('<div class="news">' + M('Rien ne presse : la flotte est en ordre. Reviens quand tu veux.') + '</div>');

    const teles = liveTele(m);
    if (teles.length) {
      h += ('<h3>' + M('Télégrammes du jour') + '</h3><div class="note">' + M('Facultatifs. Ils expirent à la fin de la journée.') + '</div>');
      // d'abord ceux qu'on peut accepter, puis les autres, puis les réponses déjà données
      const rank = function (it) { return it.done ? 2 : teleWhy(m, it) ? 1 : 0; };
      teles.slice().sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (it) {
        const d = window.DAILY.describe(it), why = it.done ? '' : teleWhy(m, it);
        const s = teleShip(m, it);
        h += '<div class="tele' + (it.done || why ? ' closed' : '') + '"><b>' + esc(d.title) + '</b><span>' + esc(it.done ? (it.result || M('Décliné.')) : d.text) + '</span>';
        if (why) h += '<div class="gone">' + M('Impossible pour l\'instant : ') + esc(why) + '</div>';
        else if (!it.done && it.to && window.DAILY.heading(s) === it.to) h += '<div class="fits">' + M('✓ Sur ta route.') + '</div>';
        // la prime de l'équipage se refuse même quand on ne peut pas la payer
        if (!it.done && (!why || d.no)) {
          h += '<div class="tb"><button data-daily="' + it.key + '" data-choice="no">' + (d.no || M('Sans moi')) + '</button>' +
            (why ? '' : '<button class="go" data-daily="' + it.key + '" data-choice="yes">' + d.yes + '</button>') + '</div>';
        }
        h += '</div>';
      });
    }
    const aboard = [];
    m.ships.forEach(function (s) { (s.extras || []).forEach(function (x) { aboard.push((x.type === 'passager' ? M('passager') : x.type === 'courrier' ? M('sac postal') : M('caisse sans papiers')) + ' → ' + portName(x.to) + ' (' + fmtInt(x.pay) + ')'); }); });
    m.ships.forEach(function (s) { (s.pax || []).forEach(function (x) { aboard.push(GAMELIB.PAX[x.kind].nom + ' (' + x.n + ') → ' + portName(x.to)); }); });
    if (aboard.length) h += ('<div class="note">' + M('À bord : ')) + esc(aboard.join(' · ')) + '</div>';

    const r = snap.race, left = r.endDay - snap.day;
    h += ('<h3>' + M('La grande affaire') + '</h3>') +
      (r.winner ? ('<div class="note">' + M('Remportée par ') + '<b>') + esc(r.winner.name) + ('</b>' + M('. La prochaine arrive au jour ')) + (r.endDay + 1) + '.</div>'
        : '<div class="news">' + fmtInt(r.prize) + M(' pièces à la première cargaison livrée à ') + esc(portName(r.port)) + (left > 0 ? M(' · encore ') + (left + 1) + M(' jours') : M(' · dernier jour')) + '.</div>');

    const mine = (snap.log || []).filter(function (e) { return e.day >= snap.day - 1 && e.kind !== 'chat' && (e.who === m.name || e.kind === 'goal' || e.kind === 'world'); }).slice(-6).reverse();
    if (mine.length) {
      h += ('<h3>' + M('Depuis hier') + '</h3>');
      mine.forEach(function (e) { h += '<div class="logline k-' + e.kind + ('"><span class="d">' + M('J')) + e.day + '</span>' + esc(e.text) + '</div>'; });
    }
    h += worldHtml();
    return h;
  }

  // les réglages : la langue et les notifications
  function paperSettings() {
    return ('<h2>' + M('Réglages') + '</h2><h3>' + M('Langue') + '</h3><div class="todo"><div class="lt"><span class="ln">') + (I18N.lang === 'en' ? 'English' : 'Français') + '</span></div><button class="go" data-lang="' + (I18N.lang === 'en' ? 'fr" lang="fr">Français' : 'en" lang="en">English') + '</button></div>' +
      (snap.dayMs >= 86400000 ? notifHtml() : '') + resumeHtml() + glossaryHtml();
  }
  // les mots de marin qui restent à l'écran, pour qui n'a jamais vu un cargo
  function glossaryHtml() {
    return '<h3>' + M('Petit lexique') + '</h3><table class="ledger lex">' + [
      [M('Cale'), M('le grand espace dans le navire où l\'on range la cargaison. Sa taille est en tonnes (t).')],
      [M('Coque'), M('le corps du navire. Elle s\'use en mer ; trop abîmée, elle peut s\'ouvrir et le navire coule.')],
      [M('À quai'), M('garé au port, le long du bord.')],
      [M('Nœud'), M('la vitesse en mer : 10 nœuds font 18,5 km/h.')],
      [M('Mille'), M('la distance en mer : 1 mille fait 1,85 km.')],
      [M('Force du vent'), M('de 0, mer plate, à 12, ouragan. À partir de 8, la coque souffre : ralentis.')],
      [M('Remorqueurs'), M('de petits bateaux puissants qui tirent ton navire dans le port, contre paiement.')],
      [M('Dockers'), M('les ouvriers du port qui chargent et déchargent le navire.')],
      [M('Second'), M('l\'officier qui te remplace. En cas d\'imprévu, il décide si tu ne réponds pas à temps.')],
      [M('Quarantaine'), M('une maladie à bord ou au port : le navire est bloqué à quai quelques jours.')],
      [M('Réputation'), M('elle fait ton classement. Elle monte avec les ports visités, l\'argent gagné et les bonnes actions.')],
    ].map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('') + '</table>';
  }
  function resumeHtml() {
    return '<h3>' + M('Reprendre sur un autre appareil') + '</h3><div class="note">' + M('Saisis ce code sur ton autre PC ou téléphone, à l\'accueil. Il donne la main sur ta compagnie : garde-le pour toi.') + '</div>' +
      '<div class="coderow"><input id="my-code" readonly value="' + esc(salon + ':' + token) + '"><button class="go" data-copycode>' + M('Copier') + '</button>' +
      (navigator.share ? '<button class="go" data-sharecode>' + M('Envoyer') + '</button>' : '') + '</div>' +
      '<div class="note">' + M('Ou reprends ici une partie commencée ailleurs :') + '</div>' +
      '<div class="coderow"><input id="in-code" placeholder="' + M('Code de reprise') + '" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="go" data-resume="in-code">' + M('Reprendre§partie') + '</button></div>';
  }
  // Android annonce parfois une copie qui n'a pas eu lieu : on copie d'abord la sélection, puis par l'API
  function copyCode() {
    const el = $('my-code'); if (!el) return;
    el.focus(); el.setSelectionRange(0, el.value.length);
    const byHand = document.execCommand('copy');
    const done = function () { toast(M('Code copié.')); };
    const failed = function () { if (byHand) done(); else toast(M('Copie impossible : appuie longuement sur le code pour le copier.')); };
    if (navigator.clipboard) navigator.clipboard.writeText(el.value).then(done, failed); else failed();
  }
  // le partage du téléphone : message, courriel, note… pour passer le code à un autre appareil
  function shareCode() {
    const el = $('my-code'); if (el) navigator.share({ text: el.value }).catch(function () {});
  }
  // code « partie:jeton » : on vérifie auprès du serveur, puis on recharge sur ce capitaine
  function resume(code, msgId) {
    const say = function (t) { if (msgId) $(msgId).textContent = t; else toast(t); };
    const c = String(code || '').trim(), i = c.indexOf(':');
    if (i < 1) { say(M('Code de reprise inconnu.')); return; }
    const room = c.slice(0, i), tok = c.slice(i + 1);
    fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resume: true, salon: room, token: tok }) })
      .then(readJson)
      .then(function (out) {
        if (!out.ok) { say(out.error || M('Code de reprise inconnu.')); return; }
        ls('pe.token', out.token); ls('pe.salon', room); ls('pe.name', out.name); ls('pe.pace', 'reel');
        location.reload();
      })
      .catch(function () { say(M('Serveur injoignable.')); });
  }

  // ligne du courtier avec le portrait du navire (peint après l'insertion, voir renderPaper)
  function shipLine(id, cond, color, html) {
    return html.replace('<div class="line">', '<div class="line shipline"><canvas class="shipcv" width="256" height="104" data-model="' + esc(id) + '" data-cond="' + Number(cond) + '" data-color="' + esc(color) + M('" role="img" aria-label="Le navire, état ') + Number(cond) + ' %"></canvas>');
  }
  function lineHtml(name, tags, sub, price, priceCls, btns, btnCls) {
    return '<div class="line"><div class="lt"><span class="ln">' + name + '</span>' + (tags || '') +
      (sub ? '<span class="ls">' + sub + '</span>' : '') + '</div>' +
      (price != null ? '<div class="lp ' + (priceCls || '') + '">' + price + '</div>' : '') +
      (btns ? '<div class="lb' + (btnCls ? ' ' + btnCls : '') + '">' + btns + '</div>' : '') + '</div>';
  }

  const why = function (t) { return '<span class="why">' + t + '</span>'; };
  const fuelLater = function (s) { return s.fuel + (s.bunker ? s.bunker.qty : 0); };
  const workTime = function (hours) { return fmtDur(hours / 24 * snap.dayMs); };
  function quayHtml(s) {
    if (!s || !quayBusy(s)) return '';
    const job = function (j, label) { return j && localNow() < j.until ? '<div class="news">' + label + (j.t0 > localNow() ? M('commence dans ') + fmtDur(j.t0 - localNow()) + ', ' : '') + M('fini dans ') + fmtDur(j.until - localNow()) + '.</div>' : ''; };
    return job(s.yard, s.yard ? M('En réparation, état ') + s.yard.cond + ' % : ' : '') + job(s.bunker, s.bunker ? M('Plein de carburant, ') + s.bunker.qty + M(' unités : ') : '') + (s.unload && localNow() < s.unload.until ? ('<div class="news">' + M('Les dockers déchargent ')) + s.unload.cargo.qty + M(' t ') + GAMELIB.ofGood(s.unload.cargo.good) + M(' : encore ') + fmtDur(s.unload.until - localNow()) + M(', puis ') + fmtInt(s.unload.total) + (M(' pièces.') + '</div>') : '') +
      (s.load ? ('<div class="news">' + (s.load.t0 > localNow() ? M('Chargement : commence dans ') + fmtDur(s.load.t0 - localNow()) + M(', cale pleine dans ') : M('Chargement : cale pleine dans '))) + fmtDur(s.load.until - localNow()) + '.</div>' : '');
  }
  // le fret est signé : avant de partir, la cale, la soute, la coque, puis le départ, chacun avec son bouton
  function departSteps(m) {
    const sh = m.ship, c = m.contract;
    if (!sh || !(c || sh.time)) return null;
    const now = localNow(), on = function (j) { return j && now < j.until; }, left = function (j) { return fmtDur(j.until - now); };
    const what = c ? c.qty + M(' t ') + GAMELIB.ofGood(c.good) + ' → ' + portName(c.to) + M(' · payé ') + fmtInt(c.total) + M(' pièces') : M('loué pour ') + sh.time.left + (sh.time.left > 1 ? M(' jours') : M(' jour')) + ' · ' + fmtInt(sh.time.rate * m.cap) + M(' pièces par jour de mer');
    let rows = '';
    const row = function (mark, name, text, panel, label) {
      rows += '<div class="step s-' + mark + '"><i>' + { ok: '✓', wait: '…', no: '!' }[mark] + '</i><span><b>' + name + '</b> ' + text + '</span>' + (panel ? '<button class="' + (mark === 'no' || panel === 'sail' ? 'primary' : 'go') + '" data-panel="' + panel + '">' + label + '</button>' : '') + '</div>';
    };
    if (c) row(on(sh.load) ? 'wait' : 'ok', M('Cale'), on(sh.load) ? (sh.load.t0 > now ? M('le chargement commence dans ') + fmtDur(sh.load.t0 - now) + M(' et dure ') + fmtDur(sh.load.until - sh.load.t0) : M('les dockers chargent, encore ') + left(sh.load)) : M('chargée'));
    if (!c) row('ok', M('Cale'), M('à la disposition du client : tu n\'as rien à charger ni à livrer'));
    // « need » à la vitesse de croisière ; on n'est bloqué que si la soute ne suffit même pas au ralenti
    const need = c ? sailPlanOf(m, c.to).need : 0, have = Math.floor(fuelLater(sh)), short = !!c && have < sailPlanOf(m, c.to, 0).need;
    if (on(sh.bunker)) row('wait', M('Carburant'), M('plein en cours, encore ') + left(sh.bunker));
    else row(short ? 'no' : have < need ? 'wait' : 'ok', M('Carburant'), have + '/' + sh.fuelCap + (need ? M(' unités, il en faut ') + need : M(' unités')), short || have < sh.fuelCap - 1 ? 'fuel' : '', M('FAIRE LE PLEIN'));
    if (on(sh.yard)) row('wait', M('Coque'), M('en réparation, encore ') + left(sh.yard));
    else row(sh.cond < ALEAS.SEAWORTHY || sh.rats ? 'no' : 'ok', M('Coque'), M('état ') + sh.cond + ' %' + (sh.cond < 100 ? M(' · réparation complète : ') + workTime(GAMELIB.yardHours(100 - sh.cond)) : ''), sh.cond < 100 || sh.rats ? 'repair' : '', M('RÉPARER'));
    const held = !!(sh.quarantine && sh.quarantine.until > snap.day), busy = quayBusy(sh);
    if (!c && !held && !busy) row('wait', M('Destination'), M('libre : va dans le port voisin que tu veux, tu es payé par jour de mer'), 'sail', M('CHOISIR'));
    else row(held || short ? 'no' : busy ? 'wait' : 'ok', M('Départ'), held ? M('retenu en quarantaine') : short ? M('fais d\'abord le plein') : busy ? M('possible dans ') + fmtDur(GAMELIB.quayUntil(sh) - now) : M('prêt à partir'), held || short || busy ? '' : 'sail', M('PARTIR'));
    const note = busy ? M('Tu peux encore faire le plein et réparer : ça se fait à la suite et retarde le départ d\'autant.') : '';
    return { what: what, html: rows + (note ? '<div class="note">' + note + '</div>' : '') };
  }
  function nextStepHtml(m) {
    const n = departSteps(m);
    return n ? '<div class="next"><b>' + (m.contract ? M('Cargaison choisie : ') : M('Navire ')) + esc(n.what) + '</b>' + n.html + '</div>' : '';
  }
  function paperFreight(m) {
    const offers = GAMELIB.offersFor(snap.seed, snap.day, m.port);
    let h = ('<h2>' + M('Cargaisons — ')) + esc(portName(m.port)) + '</h2>' +
      ('<div class="note">' + M('Choisis une marchandise à transporter : elle est chargée à bord, tu la livres dans le port indiqué, et tu es payé une fois qu\'elle est déchargée. Les offres changent chaque jour.') + '</div>') + quayHtml(m.ship && m.contract ? Object.assign({}, m.ship, { load: null }) : m.ship);
    h += nextStepHtml(m);
    if (m.contract) h += '<h3>' + M('Changer de cargaison') + '</h3>';
    offers.forEach(function (o) {
      const cur = m.contract && m.contract.to === o.to && m.contract.qty === o.qty && m.contract.good === o.good;
      const fits = o.qty <= m.cap, qh = m.ship ? GAMELIB.quayHours(m.ship.id, o.good, o.qty) / 24 * snap.dayMs : 0;
      const tags = '<span class="tag prod">→ ' + esc(portName(o.to)) + '</span>' + (o.danger ? ('<span class="tag dem">' + M('dangereux') + '</span>') : '') + (isQuarantined(o.to) ? ('<span class="tag dem">' + M('quarantaine') + '</span>') : '') + (o.limit ? ('<span class="tag dem">' + M('date limite') + '</span>') : '');
      let btn;
      if (cur) btn = why(M('choisie'));
      else if (m.ship && m.ship.time) btn = why(M('navire déjà loué'));
      else if (!fits) btn = why(M('trop lourd (') + o.qty + M(' t)'));
      else btn = '<button class="go" data-act="charter" data-offer="' + o.id + ('">' + M('Prendre cette cargaison') + '</button>');
      const need = o.limit ? o.nm / o.limit / 24 : 0, rg = m.ship ? GAMELIB.speedRange(GAMELIB.shipSpeed(m.ship)) : null;
      const e = m.ship ? estOf(m, o.to, o.total, o.danger, need ? Math.max(rg.cruise, Math.min(rg.max, Math.ceil(need))) : undefined, o.limit, o) : null;
      h += lineHtml(goodLow(o.good), tags + (e && fits && e.net < 0 ? ('<span class="tag dem">' + M('à perte') + '</span>') : ''), o.qty + M(' t · ') + o.rate + M(' pièces/t') + (e ? ' · ' + seaTime(e.days, fits ? (m.ship.unload ? Math.max(localNow(), m.ship.unload.until) : localNow()) + qh : 0) + M(' à §vitesse') + e.knots + M(' nœuds') + (fits ? M(' · à quai ') + fmtDur(qh) + M(' pour charger, autant pour décharger') : '') : '') +
        (o.limit ? ('<span class="net">' + M('À livrer en ')) + GAMELIB.fmtDays(o.limit) + ' : ' + pct(need) + M(' nœuds de moyenne') + (rg && rg.max < need ? ('. <b class="out">' + M('Trop rapide pour ce navire (')) + rg.max + (M(' nœuds au plus)') + '</b>') : e && e.need > m.ship.fuelCap ? ('. <b class="out">' + M('Réservoir trop petit à cette vitesse : ')) + e.need + M(' unités pour ') + m.ship.fuelCap + '</b>' : '') + '</span>' : '') + (e && fits ? netHtml(e) : ''), fmtInt(o.total), 'high', btn, 'wide');
    });
    h += paxHtml(m);
    h += advanceHtml(m);
    h += '<div class="note">' + M('Une cargaison à livrer avant une date limite paie mieux. Le temps compte à partir du départ, ou 24 h après la fin du chargement si tu tardes ; en retard, tu perds 20 % le premier jour, puis 10 % par jour.') + '</div>';
    // fret au temps du jour
    const to = m.timeOffer;
    h += '<h3>' + M('Mettre ton navire en location') + '</h3><div class="note">' + M('Ici, pas de cargaison à livrer : un client te loue le navire entier, avec son équipage, et s\'occupe lui-même de ce qu\'il met à bord. Tu choisis où aller, il te paie chaque jour passé en mer.') + '</div>';
    if (m.ship && m.ship.time) {
      const tm = m.ship.time;
      h += ('<div class="news">' + M('Navire loué : ')) + tm.rate + M(' pièces/t/jour · ') + tm.left + M(' jour') + (tm.left > 1 ? 's' : '') + M(' restant') + (tm.left > 1 && I18N.lang !== 'en' ? 's' : '') + ' · ' + fmtInt(tm.paid) + (M(' pièces déjà acquis, payées à la fin. Un jour compte si le navire a navigué.') + '</div>');
    } else if (!to) {
      h += ('<div class="note">' + M('Personne ne cherche à louer un navire aujourd\'hui dans ce port.') + '</div>');
    } else {
      const total = to.rate * m.cap * to.days;
      h += lineHtml(M('Location du navire'), '', to.rate + M(' pièces par tonne et par jour · ') + to.days + M(' jours · ') + fmtInt(total) + M(' pièces au bout de ') + to.days + M(' jours de navigation (cale ') + m.cap + M(' t)'), fmtInt(total), 'high',
        m.contract ? why(M('livre d\'abord ta cargaison')) : '<button class="go" data-act="time" data-offer="' + to.id + ('">' + M('Accepter la location') + '</button>'), 'wide') +
        ('<div class="note">' + M('Les jours passés à quai comptent dans la durée mais ne sont pas payés. Pendant la location, tu ne peux pas prendre d\'autre cargaison.') + '</div>');
    }
    if (m.ship) h += smuggleHtml(m);
    if (m.ship && !m.contract && !m.ship.time) h += '<h3>' + M('Rien ne te convient ?') + '</h3>' + (m.ship.laidUp
      ? lineHtml(M('Navire au repos'), '', M('Remets-le en service pour repartir.'), '', '', '<button data-panel="sail">' + M('Remettre en service') + '</button>', 'wide')
      : lineHtml(M('Partir sans cargaison'), '', M('Tu peux aller chercher une cargaison dans un autre port, ou mettre le navire au repos ici : il ne fait rien, et coûte moins cher.'), '', '', '<button data-panel="sail">' + M('Voir ces deux choix') + '</button>', 'wide'));
    return h;
  }

  // plan de voyage (jours, météo, soute) : calculé par le moteur, identique au serveur
  function sailPlanOf(m, to, kn) {
    const sh = m.ship;
    return GAMELIB.planTrip(snap.seed, m.id, sh.uid, sh.trips || 0, snap.day, m.port, to, GAMELIB.shipSpeed(sh), sh.conso, kn);
  }
  // ce que le voyage rapporte vraiment, incidents exclus
  // délais de livraison
  function when(t) { return new Date(t).toLocaleString(I18N.locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric' }); }
  function dueText(c, sea) {
    if (c && c.limit && !sea) return M(', à livrer ') + GAMELIB.fmtDays(c.limit) + M(' après le départ. Pars avant le ') + when(c.due - c.limit * snap.dayMs) + M(', sinon le délai commence sans toi');
    return c && c.due ? M(', à livrer ') + (snap.dayMs === 86400000 ? M('avant le ') + when(c.due) : M('dans ') + fmtDur(c.due - localNow())) : ''; }
  function limitOf(c) { return c && c.due ? Math.max(1e-6, Math.min(c.limit || Infinity, (c.due - localNow()) / snap.dayMs)) : 0; }
  // à quai, le délai n'a pas commencé : il court au départ, au plus tard 24 h après le chargement
  function dueAt(c) { return c.limit && !(me() && me().trip) ? Math.min(c.due, localNow() + c.limit * snap.dayMs) : c.due; }
  function lateText(c, at) {
    const d = (at - c.due) / snap.dayMs;
    return d > 0 ? GAMELIB.fmtDays(d) + M(' de retard, paiement −') + Math.round(GAMELIB.lateCut(d) * 100) + ' %' : GAMELIB.fmtDays(-d) + M(' d\'avance');
  }
  // o : le fret, pour compter les jours à quai dans les frais
  function estOf(m, to, freight, danger, kn, limit, o) { return GAMELIB.estimate(snap.seed, snap.day, m.ship, m.port, to, { knots: kn, freight: freight, danger: danger, opex: m.ship.opex, limit: limit, quay: o ? GAMELIB.quayHours(m.ship.id, o.good, o.qty) / 12 : 0 }); }
  function money(n) { return '<b class="' + (n >= 0 ? 'in' : 'out') + '">' + (n >= 0 ? '+' : '−') + fmtInt(Math.abs(n)) + '</b>'; }
  function netHtml(e) {
    return ('<span class="net">' + M('Gain net estimé : ')) + money(e.net) + M(' si tu pilotes toi-même au port · ') + money(e.netTugs) + (M(' avec des remorqueurs') + '</span>') +
      ('<span class="ls">' + M('carburant ')) + fmtInt(e.fuel) + M(' · frais ') + fmtInt(e.opex) + M(' · usure ') + fmtInt(e.wear) + M(' (coque −') + Math.round(e.wearPct) + M(' %) · remorqueurs ') + fmtInt(e.tugs) + '</span>';
  }
  // durée de la traversée, et l'heure d'arrivée quand un jour de jeu est un vrai jour
  // from : l'heure du départ, quand il faut d'abord finir à quai
  function seaTime(days, from) {
    const dep = Math.max(localNow(), from || 0);
    let h = GAMELIB.fmtDays(days) + M(' de mer');
    if (snap.dayMs === 86400000 && days >= 2) return h + M(', arrivée le ') + new Date(dep + days * 86400000).toLocaleDateString(I18N.locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    if (snap.dayMs === 86400000) {
      const now = new Date(localNow()), a = new Date(dep + days * 86400000), d = Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      h += M(', arrivée ') + (d === 0 ? M('aujourd\'hui') : d === 1 ? M('demain') : M('dans ') + d + M(' jours')) + M(' vers ') + a.getHours() + (I18N.lang === 'en' ? ':00' : ' h');
    }
    return h;
  }
  // caisse vide et soute à sec : le courtier avance de quoi partir
  function advanceHtml(m) {
    if (!m.advance) return '';
    return lineHtml(M('Avance sur ta cargaison'), '', M('Tu n\'as pas assez d\'argent pour partir. Le client paie le carburant manquant et te laisse ') + fmtInt(GAMELIB.TUG_FEE) + M(' pièces pour les remorqueurs. La somme sera retirée de ce que te rapporte la cargaison.'), fmtInt(m.advance), '',
      ('<button class="primary" data-act="advance">' + M('Demander l\'avance') + '</button>'), 'wide');
  }
  function weatherLine(m, to) {
    const b = GAMELIB.weatherFor(snap.seed, snap.day, m.port, to);
    return M('météo force ') + b + ' (' + GAMELIB.bftName(b) + ')' + (b >= 8 ? M(' — gros temps : ralentis pour épargner la coque') : '');
  }
  // le vent du jour et le baromètre pour demain : de quoi ralentir avant le coup de tabac
  function forecastHtml(tr) {
    const at = function (d) { return GAMELIB.weatherFor(snap.seed, d, tr.from, tr.to); }, b = at(snap.day), n = at(snap.day + 1), more = tr.t1 - localNow() > dayLeft();
    const say = function (f) { return M('force ') + f + ' (' + GAMELIB.bftName(f) + ')'; }, bad = b >= 8 || (more && n >= 8);
    return '<div class="note' + (bad ? ' warn' : '') + ('">' + M('Vent aujourd\'hui : ')) + say(b) + (more ? M('. Demain : ') + say(n) : '') + '.' + (bad ? M(' Ralentir épargne la coque.') : '') + (b >= 10 ? M(' La tempête fait perdre un tiers de la route.') : '') + '</div>';
  }
  // réglage de la vitesse, au nœud près, au départ comme en route : le transmetteur d'ordres de la passerelle.
  // Le levier donne l'ordre et sa case s'éclaire ; en route, l'aiguille rouge répond avec l'allure actuelle de la machine.
  // Laiton, émail et bois sont peints par tools/make-telegraph.py, dans le même repère : 340×372, axe en (170, 186).
  const TELE = 110;   // les nœuds vont de -110° à +110° autour de la verticale
  function teleAt(r, deg) { const a = deg * Math.PI / 180; return (170 + r * Math.sin(a)).toFixed(1) + ' ' + (186 - r * Math.cos(a)).toFixed(1); }
  function teleArc(r, to, sweep) { return ' A' + r + ' ' + r + ' 0 0 ' + sweep + ' ' + teleAt(r, to); }
  function teleTurn(min, max, kn) { return 'transform:rotate(' + (-TELE + (kn - min + 0.5) * 2 * TELE / (max - min + 1)).toFixed(1) + 'deg)'; }
  function teleNum(kn) { return '<text class="num" x="156" y="257">' + (kn > 9 ? Math.floor(kn / 10) : '') + '</text><text class="num" x="184" y="257">' + kn % 10 + '</text>'; }
  function speedHtml(key, min, max, def) {
    if (!seaKn || seaKn.key !== key) seaKn = { key: key, kn: def };
    const n = max - min + 1, step = 2 * TELE / n, m = me(), now = m.trip ? m.trip.plan.knots : null;
    const img = function (name) { return '<image href="/img/' + name + '.webp" width="340" height="372"/>'; };
    const word = function (id, from, to, text) {   // gravé dans la lunette : un creux sombre, une arête claire
      const t = '<textPath href="#' + id + '" startOffset="50%">' + text + '</textPath>';
      return '<path id="' + id + '" fill="none" d="M' + teleAt(128.5, from) + teleArc(128.5, to, 0) + '"/><text class="engr lit" dy=".9">' + t + '</text><text class="engr">' + t + '</text>';
    };
    let cells = '';
    for (let i = 0; i < n; i++) {
      const a = -TELE + i * step, b = a + step, t = teleAt(84, a + step / 2).split(' ');
      cells += '<g data-cell="' + (min + i) + '"' + (min + i === seaKn.kn ? ' class="on"' : '') + '><path d="M' + teleAt(108, a) + teleArc(108, b, 1) + ' L' + teleAt(55, b) + teleArc(55, a, 0) + ' Z"/><text x="' + t[0] + '" y="' + t[1] + '" dy=".35em">' + (min + i) + '</text></g>';
    }
    return '<div class="speed"><svg id="kn"' + (n > 9 ? ' class="many"' : '') + ' viewBox="-14 0 368 328" role="slider" tabindex="0" aria-label="' + M('Vitesse en nœuds') + '" aria-valuemin="' + min + '" aria-valuemax="' + max + '" aria-valuenow="' + seaKn.kn + '" data-key="' + esc(key) + '">' +
      '<defs><radialGradient id="t-lamp" gradientUnits="userSpaceOnUse" cx="170" cy="186" r="112"><stop offset=".45" stop-color="#a8480c"/><stop offset=".75" stop-color="#ffc04a"/><stop offset="1" stop-color="#c8640f"/></radialGradient>' +
      '<linearGradient id="t-glass" x1=".2" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".6" stop-color="#fff" stop-opacity=".03"/></linearGradient></defs>' +
      img('telegraph') + cells + word('t-slow', -113, -165, M('LENTE')) + word('t-full', 165, 113, M('TOUTE')) +
      '<g id="t-num">' + teleNum(seaKn.kn) + '</g><text class="unit" x="170" y="288">' + M('nœuds').toUpperCase() + '</text>' +
      (now === null ? '' : '<g class="cast"><path class="turn reply" style="' + teleTurn(min, max, now) + '" d="M168 186 L168 143 L163 143 L170 130 L177 143 L172 143 L172 186 Z"/></g>') +
      '<g class="cast"><g class="turn lever" style="' + teleTurn(min, max, seaKn.kn) + '">' + img('telegraph-lever') + '<rect class="grab" x="140" y="-4" width="60" height="134"/></g></g>' + img('telegraph-hub') +
      '<path class="glass" d="M66 166 A106 106 0 0 1 262 134 C210 128 120 138 66 166 Z"/></svg><div id="kn-out">' + speedCalc(m, seaKn.kn) + '</div></div>';
  }
  // chaque cran sonne : la cloche du transmetteur
  let bellCtx = null;
  function bell() {
    try {
      bellCtx = bellCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (bellCtx.state === 'suspended') bellCtx.resume();
      const t = bellCtx.currentTime;
      [[1870, 0.09], [2790, 0.04]].forEach(function (v) {
        const o = bellCtx.createOscillator(), g = bellCtx.createGain();
        o.frequency.value = v[0]; g.gain.setValueAtTime(v[1], t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        o.connect(g); g.connect(bellCtx.destination); o.start(t); o.stop(t + 0.36);
      });
    } catch (e) { /* pas de son sur ce navigateur */ }
  }
  function setKn(kn) {
    const el = $('kn'); if (!el) return;
    const min = Number(el.getAttribute('aria-valuemin')), max = Number(el.getAttribute('aria-valuemax'));
    kn = Math.max(min, Math.min(max, kn));
    if (kn === seaKn.kn) return;
    seaKn = { key: el.getAttribute('data-key'), kn: kn };
    el.setAttribute('aria-valuenow', kn);
    el.querySelector('.lever').setAttribute('style', teleTurn(min, max, kn));
    $('t-num').innerHTML = teleNum(kn);
    el.querySelectorAll('[data-cell]').forEach(function (c) { c.setAttribute('class', Number(c.getAttribute('data-cell')) === kn ? 'on' : ''); });
    $('kn-out').innerHTML = speedCalc(me(), kn); drawGauges($('kn-out'));
    bell();
  }
  // la case visée par le doigt : son angle autour de l'axe
  function aimKn(e) {
    const el = $('kn'); if (!el) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) * 368 / r.width - 184, y = 186 - (e.clientY - r.top) * 328 / r.height;
    const a = Math.atan2(x, y) * 180 / Math.PI;
    const min = Number(el.getAttribute('aria-valuemin')), max = Number(el.getAttribute('aria-valuemax'));
    setKn(min + Math.floor((a + TELE) / (2 * TELE / (max - min + 1))));
  }
  // en route, lâcher le levier suffit : l'ordre part à la machine (au port, c'est « Mettre le cap » qui engage)
  function giveKn() {
    const m = me(), tr = m && m.trip, kn = seaKn.kn; if (!tr || kn === tr.plan.knots) return;
    const n = GAMELIB.respeed(tr, localNow(), snap.dayMs, kn); if (!n || (n.fuel > 0 && n.fuel > m.ship.fuel)) return;
    document.querySelector('.speed .give').innerHTML = '<span>' + M('Ordre transmis à la machine') + '</span>';
    act('speed', { knots: kn }, function (out) { if (!out.ok) setKn(tr.plan.knots); });
  }
  function pct(n) { return I18N.dec(Math.round(n * 10) / 10); }
  function speedCalc(m, kn) {
    const row = function (k, v) { return '<tr><td>' + k + '</td><td>' + v + '</td></tr>'; };
    // l'ordre se donne juste sous le cadran ; sa place reste prise même sans bouton, pour que rien ne saute sous le doigt
    const order = function (x) { return '<div class="give">' + x + '</div><table>'; };
    if (m.trip) {
      const tr = m.trip, now = localNow(), n = GAMELIB.respeed(tr, now, snap.dayMs, kn);
      if (!n) return '';
      const same = kn === tr.plan.knots, lack = n.fuel > 0 && n.fuel > m.ship.fuel;
      const cc = m.contract && m.contract.due ? m.contract : null;
      return order(lack ? why(M('PAS ASSEZ DE CARBURANT')) : '<span>' + (same ? M('Allure actuelle : ') : M('Lâche le levier pour passer à ')) + kn + ' ' + M('nœuds') + '</span>') +
        row(M('Arrivée'), seaTime((n.t1 - now) / snap.dayMs)) + (cc ? row(M('Délai'), '<span class="' + (n.t1 > cc.due ? 'out' : 'in') + '">' + lateText(cc, n.t1) + '</span>') : '') +
        row(M('Carburant'), same || !n.fuel ? M('inchangé') : n.fuel > 0 ? fmtInt(n.fuel) + (n.fuel > 1 ? M(' unités') : M(' unité')) + M(' de plus') : fmtInt(-n.fuel) + (n.fuel < -1 ? M(' unités rendues') : M(' unité rendue')) + M(' au réservoir')) +
        row(M('Réserve à l\'arrivée'), '<span class="' + (m.ship.fuel - n.fuel < 0 ? 'out' : 'in') + '">' + (m.ship.fuel - n.fuel < 0 ? M('il manquera ') + fmtInt(Math.ceil(n.fuel - m.ship.fuel)) : fmtInt(Math.floor(m.ship.fuel - n.fuel))) + (M(' unités') + '</span>')) +
        row(M('Coque, sur le reste de la route'), M('environ −') + pct(GAMELIB.hullExpected((n.t1 - now) / snap.dayMs, n.x)) + ' %') +
        row(M('Aujourd\'hui, force ') + GAMELIB.weatherFor(snap.seed, snap.day, tr.from, tr.to), '−' + pct(GAMELIB.hullPerDay(GAMELIB.weatherFor(snap.seed, snap.day, tr.from, tr.to), n.x)) + M(' % par jour')) + '</table>';
    }
    const to = pendingSail.to, c = m.contract && m.contract.to === to ? m.contract : null, e = estOf(m, to, c ? c.total : 0, c && c.danger, kn, limitOf(c), c), lack = e.need > m.ship.fuel;
    return order(lack ? why(M('PAS ASSEZ DE CARBURANT')) : '<button class="go" data-act="setsail" data-kn="' + kn + '">' + M('EN ROUTE') + '</button>') +
      row(M('Traversée'), seaTime(e.days)) + (c && c.due ? row(M('Délai'), '<span class="' + (e.late > 0 ? 'out' : 'in') + '">' + lateText({ due: dueAt(c) }, localNow() + e.days * snap.dayMs) + '</span>') : '') +
      row(M('Carburant'), e.need + (e.need > 1 ? M(' unités') : M(' unité')) + M(' sur ') + Math.floor(m.ship.fuel) + M(' dans le réservoir')) +
      row(M('Réserve à l\'arrivée'), '<span class="' + (m.ship.fuel - e.need < e.need * 0.08 ? 'out' : 'in') + '">' + (lack ? M('aucune') : fmtInt(Math.floor(m.ship.fuel - e.need)) + M(' unités')) + '</span>') +
      row(M('Coque'), M('environ −') + pct(e.wearPct) + ' %') +
      row(c ? M('Gain net estimé') : M('Coût du voyage'), money(e.net)) + '</table>' + gaugeHtml(m.ship, e.need, to);
  }
  // « On the Open Sea » : destination, fret à bord, distance, et la vitesse à choisir
  function paperOpenSea(m) {
    const to = pendingSail.to, c = m.contract && m.contract.to === to ? m.contract : null, pl = sailPlanOf(m, to);
    return ('<h2>' + M('En haute mer') + '</h2><div class="news">' + M('La traversée n\'a pas commencé : le navire attend ton ordre. Une fois le cap mis, pas de demi-tour.') + '</div><div class="note">' + M('Le port est derrière toi. Cap sur ') + '<b>') + esc(portName(to)) + ('</b>' + M(', à ')) + fmtInt(pl.nm) + ' milles. ' +
      (c ? M('À bord : ') + c.qty + M(' t ') + GAMELIB.ofGood(c.good) + M(', payé ') + fmtInt(c.total) + M(' pièces') + dueText(c, !!m.trip) + '.' : M('Cale vide.')) + '</div>' +
      '<div class="note' + (pl.bft >= 8 ? ' warn' : '') + '">' + M('Vent force ') + pl.bft + ' (' + GAMELIB.bftName(pl.bft) + ').' + (pl.bft >= 8 ? M(' Ralentir épargne la coque, forcer l\'abîme.') : '') + '</div>' +
      (m.ship.cond < ALEAS.SEAWORTHY ? ('<div class="note warn">' + M('Navire inapte à la mer, à ')) + m.ship.cond + M(' % d\'état. Risque que la coque s\'ouvre sur cette route : environ ') + Math.max(1, Math.round(100 * GAMELIB.breachRisk(m.ship.cond, pl.bft, 1, pl.nm / pl.knots * pl.x / 24))) + (M(' %. S\'il coule, l\'assurance ne paie que la moitié.') + '</div>') : '') +
      riskHtml(m, to, true) +
      speedHtml(m.ship.uid + ':' + (m.ship.trips || 0) + ':' + to, pl.min, pl.max, Math.min(pl.max, pl.knots)) +
      ('<div class="note">' + M('Le mauvais temps fait brûler plus de carburant que prévu. Garde une réserve : en panne sèche en pleine mer, le carburant se paie très cher.') + '</div>') +
      ('<div class="line"><div class="lb wide"><button data-act="stay">' + M('RESTER À QUAI') + '</button></div></div>');
  }
  // zones à risque sur la route : niveau du jour, et assurance de guerre au départ
  function riskHtml(m, to, ask) {
    const rs = MONDE.risksOf(snap.seed, snap.day, m.port, to).filter(function (r) { return r.t >= MONDE.RISK_FROM; });
    if (!rs.length) return '';
    const prem = MONDE.warPremium(snap.seed, snap.day, m.port, to, m.ship.value);
    return ('<div class="note warn">' + M('La route passe par ')) + rs.map(function (r) { return esc(r.name) + ' : ' + MONDE.levelOf(r.t) + ' (' + Math.round(r.t) + M(' sur 100)') + (r.kind === 'pirates' ? M(', pirates') : ''); }).join(' ; ') + '.</div>' +
      (ask ? '<label class="cover"><input type="checkbox" id="cover"' + (coverOn ? ' checked' : '') + ('>' + M(' Assurance risques de guerre : ')) + fmtInt(prem) + (M(' pièces. Elle paie rançons, réparations et coque abîmée par les pirates ou les combats.') + '</label>') : '');
  }
  // l'état du monde : les zones, leur tension, leur tendance
  function worldHtml() {
    return ('<h3>' + M('Points chauds') + '</h3><div class="note">' + M('Le carburant coûte aujourd\'hui ')) + Math.round(MONDE.fuelIndex(snap.seed, snap.day) * 100) + (M(' % de son prix ordinaire. Une route exposée paie mieux.') + '</div><div class="zones">') + MONDE.ZONES.map(function (z) {
      const t = MONDE.tension(snap.seed, snap.day, z.id), d = t - MONDE.tension(snap.seed, Math.max(1, snap.day - 7), z.id), l = MONDE.levelOf(t);
      return { t: t, h: '<div class="zone"><span>' + esc(z.name.charAt(0).toUpperCase() + z.name.slice(1)) + (z.kind === 'pirates' ? ' <small>pirates</small>' : '') + '</span><i class="' + (t >= 60 ? 'hot' : t >= 40 ? 'warm' : '') + '"><b style="width:' + Math.round(t) + '%"></b></i><span>' + l + (d > 4 ? ' ↗' : d < -4 ? ' ↘' : '') + '</span></div>' };
    }).sort(function (a, b) { return b.t - a.t; }).map(function (x) { return x.h; }).join('') + '</div>';
  }
  // ce que le choix change vraiment : l'arrivée, et le délai du fret s'il y en a un
  function afterText(m, o) {
    if (m.trip.ev && m.trip.ev.id === 'naufrage' && o.k === 'quitte') return '';   // il n'arrivera pas
    const c = m.contract, at = GAMELIB.arrivalAfter(m.trip, o, localNow(), snap.dayMs);
    return M('Arrivée ') + (snap.dayMs === 86400000 ? M('le ') + when(at) : M('dans ') + fmtDur(at - localNow())) + (c && c.due ? ' : ' + lateText(c, at) : '');
  }
  function aleaHtml(m) {
    const ev = m.trip.ev; if (!ev) return '';
    const d = ALEAS.describe(ev);
    return '<div class="alea"><h3>' + esc(d.title) + '</h3><p>' + esc(d.text) + '</p>' + (m.trip.cover && ['zone', 'pirates', 'sommation', 'loran', 'frappe'].indexOf(ev.id) >= 0 ? ('<p>' + M('Assuré contre les risques de guerre.') + '</p>') : '') +
      d.options.map(function (o) { return '<button class="go" data-act="alea" data-choice="' + o.k + '">' + esc(o.label) + '<small>' + esc(o.sub) + '</small>' + (afterText(m, o) ? '<small>' + esc(afterText(m, o)) + '</small>' : '') + '</button>'; }).join('') +
      (m.ship.cond < 45 && ev.id !== 'naufrage' ? ('<p>' + M('Coque à ')) + m.ship.cond + (M(' % : un gros choc de plus peut couler le navire.') + '</p>') : '') + '<div class="note">' + (d.stop ? M('Le navire est arrêté. ') : '') + M('Sans ordre d\'ici ') + fmtDur(ev.until - localNow()) + M(', ton second choisira « ') + esc(d.options.find(function (o) { return o.k === d.def; }).label.toLowerCase()) + '\u00a0».</div></div>';
  }
  const AGENT_TXT = M('Il joue à ta place. Quand un navire attend depuis un jour, il choisit une cargaison, fait le plein et le fait partir avec des remorqueurs. Il garde ') + Math.round(GAMELIB.AGENT.fee * 100) + M(' % de ce que paie la cargaison. Il refuse les cargaisons pressées, dangereuses ou en zone de guerre, et les navires sous ') + GAMELIB.AGENT.cond + M(' % d\'état. Si toute la flotte lui est confiée, il tient aussi les comptes : plus de vols.');
  function agentLine(s) {
    return lineHtml(esc(s.name), s.agent ? '<span class="tag prod">agent</span>' : '', s.stuck ? esc(s.stuck.text) : s.agent ? M('l\'agent s\'en occupe') : M('c\'est toi qui décides'), null, '',
      '<button class="go" data-act="agent" data-uid="' + s.uid + '" data-on="' + (s.agent ? 0 : 1) + '">' + (s.agent ? M('Reprendre la main') : M('Confier à l\'agent')) + '</button>', 'wide');
  }
  const PAYS = [['low', M('Paie maigre')], ['normal', M('Paie normale')], ['high', M('Bonne paie')]];
  function crewLine(s) {
    const mood = s.morale >= 80 ? M('content') : s.morale >= GAMELIB.MORALE_LOW ? M('calme§équipage') : M('mécontent');
    const btns = PAYS.filter(function (p) { return p[0] !== s.pay; }).map(function (p) { return '<button class="go" data-act="wages" data-uid="' + s.uid + '" data-level="' + p[0] + '">' + p[1] + '</button>'; }).join('');
    return lineHtml(esc(s.name), '<span class="tag ' + (s.morale >= GAMELIB.MORALE_LOW ? 'prod' : 'dem') + '">' + mood + '</span>',
      PAYS.find(function (p) { return p[0] === s.pay; })[1] + ' : ' + fmtInt(s.wages) + M(' pièces par jour · moral ') + s.morale + M(' sur 100'), null, '', btns, 'wide');
  }
  function smuggleHtml(m) {
    const c = m.ship.contra, o = m.smuggle;
    const heat = m.heat >= 5 ? M(' La douane te surveille : ') + m.heat + M(' sur 100.') : '';
    if (c) return ('<h3>' + M('Au bar du port') + '</h3><div class="note">' + M('Dans la cachette : ')) + esc(TRAFIC.KINDS[c.kind].name) + M(' pour ') + esc(portName(c.to)) + ', ' + fmtInt(c.pay - c.adv) + M(' pièces à la livraison.') + heat + '</div>';
    if (!o) return m.heat >= 5 ? ('<h3>' + M('Au bar du port') + '</h3><div class="note">' + M('Personne ce soir.')) + heat + '</div>' : '';
    return ('<h3>' + M('Au bar du port') + '</h3>') + lineHtml(M('« Tu vas à ') + esc(portName(o.to)) + M(', à ce qu\'on dit ? »'), ('<span class="tag dem">' + M('contrebande') + '</span>'), M('Un homme cherche à faire passer ') + esc(o.name) + '. ' + fmtInt(o.adv) + M(' pièces tout de suite, ') + fmtInt(o.pay - o.adv) + M(' à la livraison, en plus de ta cargaison normale. Risque de fouille à l\'arrivée : ') + Math.round(o.risk * 100) + M(' %. Si tu te fais prendre : amende de ') + fmtInt(TRAFIC.fineOf(o)) + M(' pièces, navire bloqué deux jours et réputation en baisse.') + (m.contract && m.contract.to !== o.to ? (' <b class="out">' + M('Ta cargaison va à ')) + esc(portName(m.contract.to)) + M(', pas à ') + esc(portName(o.to)) + '.</b>' : '') + heat, fmtInt(o.pay), 'high',
      '<button class="go" data-act="smuggle" data-offer="' + esc(o.id) + ('">' + M('Cacher ça à bord') + '</button>'), 'wide');
  }
  // passagers payants, sous les frets
  function paxHtml(m) {
    const sh = m.ship; if (!sh) return '';
    const max = GAMELIB.CABINS[sh.id], used = GAMELIB.paxAboard(sh), list = GAMELIB.paxOffers(snap.seed, snap.day, m.port);
    let h = '<h3>' + M('Passagers payants') + '</h3><div class="note">' + M('Cabines occupées : ') + used + '/' + max + M('. Ils paient à l\'arrivée. Un cargo en prend douze au plus.') + '</div>';
    (sh.pax || []).forEach(function (x) { h += '<div class="news">' + M('À bord : ') + GAMELIB.PAX[x.kind].nom + ' (' + x.n + ') → ' + esc(portName(x.to)) + ' · ' + fmtInt(x.fare) + M(' pièces.') + '</div>'; });
    const open = list.filter(function (o) { return !(sh.pax || []).some(function (x) { return x.id === o.id; }); });
    if (!open.length) return h + '<div class="note">' + M('Personne d\'autre n\'attend aujourd\'hui.') + '</div>';
    open.forEach(function (o) {
      const dest = m.contract ? m.contract.to : (sh.pax || []).length ? sh.pax[0].to : o.to;
      const no = sh.rats ? M('rats à bord') : sh.laidUp ? M('au repos') : m.contract && m.contract.danger ? M('cargaison dangereuse') : dest !== o.to ? M('autre route') : used + o.n > max ? M('pas de cabine') : '';
      h += lineHtml(GAMELIB.PAX[o.kind].nom + ' (' + o.n + ') → ' + esc(portName(o.to)), o.limit ? '<span class="tag dem">' + M('pressés') + '</span>' : '', fmtInt(o.each) + M(' pièces par personne') + (o.limit ? M(' · attendus en ') + workTime(o.limit * 24) + M(', sinon moitié prix') : ''), fmtInt(o.fare), '',
        no ? why(no) : '<button class="go" data-act="book" data-offer="' + esc(o.id) + '">' + M('Embarquer') + '</button>');
    });
    return h;
  }

  function paperSail(m) {
    const sh = m.ship;
    if (pendingSail && pendingSail.out && pendingSail.uid === sh.uid) return paperOpenSea(m);
    // quarantaine (fièvre) : le navire est retenu à quai, le départ est impossible (revue M1)
    const retenu = !!(sh.quarantine && (sh.quarantineLeft || (sh.quarantine.until - snap.day)) > 0);
    let h = '<h2>' + (sh.time ? M('Choisis ta destination') : M('Partir')) + '</h2>';
    if (m.ship.cond < ALEAS.SEAWORTHY) h += ('<div class="note warn">' + M('Navire inapte à la mer, à ')) + m.ship.cond + (M(' % d\'état : la coque peut s\'ouvrir en route. S\'il coule, l\'assurance ne paie que la moitié. Répare-le avant de partir.') + '</div>');
    if (retenu) h += ('<div class="note warn">' + M('Navire retenu en quarantaine (fièvre) jusqu\'au jour ')) + sh.quarantine.until + (M(' : le départ est impossible tant que la quarantaine n\'est pas levée.') + '</div>');
    h += quayHtml(sh);
    const busy = quayBusy(sh);
    if (sh.laidUp) {
      return h + ('<div class="news">' + M('Navire au repos : il reste à quai et ne coûte que 40 % des frais habituels. Remets-le en service pour repartir, c\'est immédiat.') + '</div>') +
        ('<div class="line"><div class="lb wide"><button class="primary" data-act="layup" data-on="0">' + M('REMETTRE EN SERVICE') + '</button></div></div>');
    }
    if (sh.time) h += '<div class="news">' + M('Un client loue ton navire et sa cale : rien à livrer, tu vas où tu veux. Chaque jour de mer rapporte ') + fmtInt(sh.time.rate * m.cap) + M(' pièces, un jour entier à quai ne rapporte rien.') + '</div><div class="note">' +
      M('Reste ') + sh.time.left + (sh.time.left > 1 ? M(' jours') : M(' jour')) + M(' de contrat, ') + fmtInt(sh.time.paid) + M(' pièces déjà acquises, versées à la fin. Les longues traversées rapportent le plus ; à l\'arrivée, repars vite.') + '</div>';
    h += ('<div class="note">' + M('Durées calculées à la vitesse normale du navire. Tu règles ta vitesse une fois sorti du port, et quand tu veux en route.') + '</div>');
    if (m.contract) {
      const c = m.contract, pl = sailPlanOf(m, c.to), okFuel = fuelLater(sh) >= sailPlanOf(m, c.to, 0).need, e = estOf(m, c.to, c.total, c.danger, undefined, limitOf(c), c);
      h += ('<div class="note">' + M('Cargaison choisie : ') + '<b>') + c.qty + M(' t ') + GAMELIB.ofGood(c.good) + (c.danger ? M(' (dangereux)') : '') + ' → ' + esc(portName(c.to)) + ('</b>' + M(' · payé ')) + fmtInt(c.total) + M(' pièces') + dueText(c) + '.</div>';
      if (true) h += riskHtml(m, c.to);
      const fares = (sh.pax || []).filter(function (x) { return x.to === c.to; }).reduce(function (a, x) { return a + x.fare; }, 0);
      if (fares) h += '<div class="note">' + M('Billets des passagers, en plus : ') + '<b>' + fmtInt(fares) + '</b>' + M(' pièces.') + '</div>';
      if (e.late > 0) h += ('<div class="note warn">' + M('À la vitesse de croisière, tu arrives en retard. Il faudra ')) + Math.ceil(pl.nm / limitOf(c) / 24) + M(' nœuds de moyenne ; ce navire en fait ') + pl.max + (M(' au plus.') + '</div>');
      h += lineHtml(esc(portName(c.to)), isQuarantined(c.to) ? ('<span class="tag dem">' + M('quarantaine') + '</span>') : '', seaTime(pl.base, GAMELIB.quayUntil(sh)) + ' (' + fmtInt(pl.nm) + M(' milles à ') + pl.knots + M(' nœuds) · ') + weatherLine(m, c.to) + M(' · carburant à prévoir : ') + pl.need + M(' unités (réservoir ') + Math.floor(fuelLater(sh)) + '/' + sh.fuelCap + ')' + netHtml(e),
        fmtInt(c.total), 'high', busy ? why(M('Encore ') + fmtDur(GAMELIB.quayUntil(sh) - localNow())) : !okFuel || retenu ? '' : '<button class="go" data-act="sail" data-to="' + c.to + ('">' + M('Partir') + '</button>'), 'wide');
      if (isQuarantined(c.to) && pl.base < 5) h += ('<div class="note warn">' + M('Attention : ')) + esc(portName(c.to)) + M(' est en quarantaine (fièvre). À l\'entrée, le navire risque d\'y être retenu ') + GAMELIB.QUARANTINE_DAYS + (M(' jours et la coque d\'en prendre.') + '</div>');
      if (!okFuel) h += ('<div class="note warn">' + M('Pas assez de carburant : il manque ')) + Math.ceil(pl.need - fuelLater(sh)) + M(' unités.') + (m.advance ? '' : M(' Touche FAIRE LE PLEIN.')) + '</div>' + advanceHtml(m);
    } else {
      if (!sh.time) h += '<div class="note">' + M('Aucune cargaison choisie : tu peux aller dans un autre port, mais ce voyage ne rapporte rien et brûle du carburant.') + '</div>';
      // un jour est payé si le navire est en mer à minuit ; celui du départ compte toujours
      const paidDays = function (base) { const left = dayLeft() / snap.dayMs; return Math.min(sh.time.left, base > left ? 1 + Math.floor(base - left) : 1); };
      WORLD.neighbors(m.port).forEach(function (id) {
        const nb = WORLD.portById(id), pl = sailPlanOf(m, id), okFuel = fuelLater(sh) >= sailPlanOf(m, id, 0).need;
        h += lineHtml(esc(nb.name), isQuarantined(id) ? ('<span class="tag dem">' + M('quarantaine') + '</span>') : '', (sh.time ? '' : M('ce port achète : ') + nb.demands.map(goodName).join(', ') + ' · ') + seaTime(pl.base) + ' (' + fmtInt(pl.nm) + M(' milles à ') + pl.knots + M(' nœuds) · ') + weatherLine(m, id) + M(' · carburant ') + pl.need + M(' unités') + ((sh.pax || []).some(function (x) { return x.to === id; }) ? M(' · passagers à bord pour ce port') : '') + (okFuel ? '' : M(' (pas assez de carburant)')) + (sh.time ? '<span class="net">' + paidDays(pl.base) + (paidDays(pl.base) > 1 ? M(' jours payés : ') : M(' jour payé : ')) + money(paidDays(pl.base) * sh.time.rate * m.cap) + M(' · frais du voyage : ') + money(estOf(m, id, 0).net) + '</span>' : M(' · coût du voyage à vide : ') + fmtInt(-estOf(m, id, 0).net) + M(' pièces')),
          null, '', !okFuel || retenu || busy ? '' : '<button class="go" data-act="sail" data-to="' + id + '">' + (sh.time ? M('Aller à ') + esc(nb.name) : M('Y aller sans cargaison')) + '</button>', 'wide');
      });
    }
    h += ('<h3>' + M('À quai') + '</h3>') +
      (sh.rats && sh.cond < 100 ? lineHtml(M('Rats dans la cale'), '<span class="tag dem">rats</span>', M('un navire mal tenu s\'infeste : les rats rongent la cargaison (') + Math.round(GAMELIB.RATS_CARGO * 100) + M(' % du paiement) et la coque (') + GAMELIB.RATS_HULL + M(' %). Fais réparer le navire pour les chasser.'), null, '',
        ('<button class="go" data-act="repair" data-target="100">' + M('RÉPARER LE NAVIRE') + '</button>'), 'wide') : '') +
      (sh.quarantine ? lineHtml(M('Quarantaine (fièvre)'), ('<span class="tag dem">' + M('retenu') + '</span>'), M('le navire est retenu à quai jusqu\'au jour ') + sh.quarantine.until + M(' : il ne peut pas partir avant.'), null, '', '', 'wide') : '') +
      (sh.rats ? ('<div class="ratline"><canvas id="rat-cv" width="138" height="84"></canvas><span>' + M('Des rats ont infesté la cale.') + '</span></div>') : '') +
      lineHtml(M('Sortir du port et y entrer'), '', M('au départ comme à l\'arrivée, tu pilotes toi-même le navire dans le port, c\'est gratuit, et ta première arrivée réussie dans un port donne +1 de réputation. Tu peux aussi laisser faire des remorqueurs, de petits bateaux qui tirent le tien : ils prennent ') + fmtInt(GAMELIB.TUG_FEE) + M(' pièces. Ils viennent aussi si tu rates la manœuvre.') + (sh.thruster ? M(' Ce navire sait aussi glisser de côté (boutons TRANSV, touches Q et E).') : M(' Ce navire ne sait pas glisser de côté.')), null, '', '', 'wide') +
      (sh.time ? '' : lineHtml(M('Mettre le navire au repos'), '', M('le navire reste à quai sans rien faire, l\'équipage rentre chez lui et les frais tombent à 40 %. Utile s\'il n\'y a rien à transporter. Tu le remets en service quand tu veux') + (m.contract ? M('. Attention, la cargaison à bord sera perdue') : ''), null, '',
        ('<button class="go" data-act="layup" data-on="1">' + M('METTRE AU REPOS') + '</button>'), 'wide'));
    return h;
  }

  function tugBtn(m, act) { return m.money >= GAMELIB.TUG_FEE ? '<button class="go" data-act="' + act + '">' + M('PAYER DES REMORQUEURS — ') + fmtInt(GAMELIB.TUG_FEE) + '</button>' : ''; }
  function paperSea(m) {
    const tr = m.trip, dest = WORLD.portById(tr.to);
    const now = localNow(), u = GAMELIB.progress(tr, now);
    const raft = tr.plan && tr.plan.event === 'naufrage' && tr.told && !tr.rescueDone;
    const ice = !!(tr.ice && tr.told && !tr.ice.done);
    const twin = !!(PE.Field && m.ship && PE.Field.HULLS[m.ship.id] && PE.Field.HULLS[m.ship.id].twin);
    let h = '<h2>' + (tr.enter ? M('À l\'entrée du port') : M('En haute mer')) + '</h2>' + (tr.enter ? '' : aleaHtml(m)) +
      (tr.enter ? lineHtml(M('Entrée à ') + esc(dest.name), isQuarantined(tr.to) ? ('<span class="tag dem">' + M('quarantaine') + '</span>') : '', M('le navire attend devant le port. Entre dans le port et gare-le dans la zone bleue, à l\'arrêt, l\'avant dans le sens de la flèche : c\'est gratuit, et la première fois donne +1 de réputation. Si tu rates, des remorqueurs finissent le travail (') + fmtInt(GAMELIB.TUG_FEE) + M(' pièces).') + (isQuarantined(tr.to) ? M(' Attention : ce port est en quarantaine (fièvre) — le navire risque d\'y être retenu ') + GAMELIB.QUARANTINE_DAYS + M(' jours.') : ''), null, '',
        ('<button class="go" data-enter="1">' + M('PILOTER MOI-MÊME') + '</button>') + tugBtn(m, 'entertug'), 'wide') : '') +
      (raft ? lineHtml(M('Naufragé en vue'), '', M('un radeau dérive près du navire : approche-le, puis avance à la même vitesse et dans la même direction que lui pour le repêcher · prime ') + fmtInt((tr.plan.detail && tr.plan.detail.reward) || 400) + M(' pièces'), null, '',
        ('<button class="go" data-rescue="1">' + M('ALLER LE CHERCHER') + '</button>'), 'wide') : '') +
      (ice ? lineHtml(M('Champ d\'icebergs en vue'), '', M('le navire est au milieu des glaces : passe entre les icebergs jusqu\'au cadre bleu, à gauche, ou paie des remorqueurs qui le feront pour toi (') + fmtInt(GAMELIB.TUG_FEE) + M(' pièces). Si tu ne fais rien, les remorqueurs s\'en chargeront à l\'arrivée. Plus le navire est gros, plus le passage est étroit.') + (twin ? M(' Ce porte-conteneurs tourne vite, même à l\'arrêt.') : ''), null, '',
        ('<button class="go" data-ice="1">' + M('PILOTER MOI-MÊME') + '</button>') + tugBtn(m, 'icetug'), 'wide') : '') +
      (tr.shoal && tr.told && !tr.shoal.done ? lineHtml(M('Bancs de sable en vue — ') + esc(tr.shoal.zone), '', M('l\'eau est peu profonde ici : passe entre les bancs de sable jusqu\'au cadre bleu, à gauche. Si tu en touches un, le navire reste coincé : coque endommagée (−') + GAMELIB.SHOAL_HIT + M(' % d\'état) et remorqueurs à payer (') + fmtInt(GAMELIB.TUG_FEE) + M(' pièces). Si tu ne fais rien, les remorqueurs s\'en chargeront à l\'arrivée. Plus le navire est gros, plus le passage est étroit.') + (twin ? M(' Ce porte-conteneurs tourne vite, même à l\'arrêt.') : ''), null, '',
        ('<button class="go" data-shoal="1">' + M('PILOTER MOI-MÊME') + '</button>') + tugBtn(m, 'shoaltug'), 'wide') : '') +
      (tr.enter ? ('<div class="note">' + M('Le navire attend devant ')) + esc(dest.name) + (M(' : une fois garé à quai, il pourra décharger.') + '</div>')
        : ('<div class="note">' + M('Cap actuel : ')) + esc(dest.name) + ' (' + Math.round(u * 100) + M(' %) — arrivée dans ') + fmtDur(etaOf(tr) - localNow()) + (tr.plan && tr.plan.nm ? ' · ' + fmtInt(Math.round(tr.plan.nm * (1 - u))) + M(' milles') : '') + '.' +
          (m.contract ? M(' Cargaison à bord pour ') + esc(portName(m.contract.to)) + dueText(m.contract, true) + '.' : M(' Sans cargaison.')) + '</div>');
    const tankHtml = tr.enter ? '' : gaugeHtml(m.ship, GAMELIB.burnLeft(tr, localNow()), tr.to);
    if (tr.enter) return h;
    if (m.ship.fuel < -0.5 && !(tr.ev && tr.ev.id === 'sec')) h += ('<div class="note warn">' + M('Carburant trop juste : il manquera ')) + Math.ceil(-m.ship.fuel) + (M(' unités avant le port. Ralentis pour en économiser, sinon c\'est la panne sèche.') + '</div>');
    if (m.ship.contra) h += ('<div class="note">' + M('Dans la cachette : ')) + esc(TRAFIC.KINDS[m.ship.contra.kind].name) + M(' pour ') + esc(portName(m.ship.contra.to)) + '.</div>';
    if (tr.ev && tr.ev.stop) return h + tankHtml;
    if (tr.plan && tr.plan.mile && now < tr.t1) h += forecastHtml(tr) + ('<h3>' + M('Vitesse') + '</h3>') + speedHtml(m.ship.uid + ':' + tr.to + ':' + tr.plan.knots, tr.plan.min, tr.plan.max, tr.plan.knots);
    h += tankHtml;
    if (now >= tr.t1) h += ('<div class="note">' + M('Arrivée imminente.') + '</div>');
    return h;
  }

  function paperFuel(m) {
    const sh = m.ship, room = Math.max(0, sh.fuelCap - fuelLater(sh)), price = m.fuelPrice;
    const go = m.contract && m.port ? sailPlanOf(m, m.contract.to) : null;
    let h = ('<h2>' + M('Carburant') + '</h2>') + gaugeHtml(sh, go ? go.need : 0, go ? m.contract.to : '') +
      ('<div class="note">' + M('Consommation : ')) + sh.conso + (M(' unités par jour de mer à la vitesse de croisière · prix ici : ') + '<b>') + price + (M(' pièces l\'unité') + '</b>.</div>');
    h += quayHtml(sh);
    if (room <= 0) return h + ('<div class="note">' + (sh.bunker ? M('Le plein est commandé.') : M('Le réservoir est plein.')) + '</div>');
    h += advanceHtml(m);
    // niveaux du manuel : 25 %, 50 %, 75 %, 100 %
    [100, 75, 50, 25].forEach(function (pct) {
      const target = Math.round(sh.fuelCap * pct / 100);
      const n = Math.min(room, target - Math.floor(fuelLater(sh)));
      if (n <= 0) return;
      const afford = m.money >= n * price;
      h += lineHtml(M('Réservoir à ') + pct + ' %', '', '+' + n + M(' unités · ') + n + ' × ' + price + M(' pièces') + (afford ? '' : M(' — caisse insuffisante')) + M(' · durée : ') + workTime(sh.bunker ? n / 200 : GAMELIB.bunkerHours(n)), fmtInt(n * price), pct === 100 ? 'high' : '',
        !afford ? '' : '<button class="' + (pct === 100 ? 'primary' : 'go') + '" data-act="refuel" data-qty="' + n + ('">' + M('Remplir à ')) + pct + ' %</button>', 'wide');
    });
    h += ('<div class="note">' + M('Le plein prend du temps (200 unités à l\'heure) : le navire ne part pas avant la fin.') + '</div>');
    return h;
  }

  function paperRepair(m) {
    const sh = m.ship, md = GAMELIB.SHIPS.filter(function (s) { return s.id === sh.id; })[0] || GAMELIB.SHIPS[0];
    const yard = sh.yard && localNow() < sh.yard.until ? sh.yard : null, from = yard ? yard.cond : sh.cond;
    let h = ('<h2>' + M('Réparation — ')) + esc(sh.name) + '</h2>';
    if (yard) {   // déjà au chantier : d'où il part, où il va, quand, et quoi faire en attendant
      h += '<div class="news">' + M('Le navire est en réparation : sa coque passe de ') + sh.cond + M(' % à ') + yard.cond + ' %. ' + (yard.t0 > localNow() ? M('Les travaux commencent dans ') + fmtDur(yard.t0 - localNow()) + M(' et finissent dans ') : M('Travaux finis dans ')) + fmtDur(yard.until - localNow()) + '.</div>' +
        quayHtml(Object.assign({}, sh, { yard: null })) + '<div class="note">' + M('Il ne peut pas partir avant.') + (m.contract || sh.time || sh.laidUp ? '' : ' ' + M('Tu peux déjà choisir sa prochaine cargaison : le chargement commencera dès la fin des travaux.')) + '</div>' +
        (m.contract || sh.time || sh.laidUp ? '' : '<div class="line"><div class="lb wide"><button class="go" data-panel="freight">' + M('CHOISIR UNE CARGAISON') + '</button></div></div>');
      if (from >= 100) return h;
      h += '<h3>' + M('Aller plus loin') + '</h3>';
    } else {
      h += ('<div class="note">' + M('État : ') + '<b>') + sh.cond + ' %</b>. ' + (from >= 100 ? M('Navire en parfait état, rien à réparer.') : M('L\'état joue sur la vitesse et le navire s\'use à chaque traversée. Choisis le niveau de réparation.')) + '</div>' + quayHtml(sh);
      if (from >= 100) return h;
    }
    [100, 75, 50].forEach(function (t) {
      if (t <= from) return;
      const cost = Math.max(1, Math.round(md.price * (t - from) / 100 * GAMELIB.REPAIR));
      const afford = m.money >= cost;
      h += lineHtml(t === 100 ? M('Réparation complète, à 100 %') : M('Réparation partielle, à ') + t + ' %', '', M('remet l\'état de ') + from + M(' % à ') + t + ' %' + M(' · durée : ') + workTime(sh.yard ? 0.4 * (t - from) : GAMELIB.yardHours(t - from)), fmtInt(cost), t === 100 ? 'high' : '',
        !afford ? why(M('il manque ') + fmtInt(cost - m.money) + M(' pièces')) : '<button class="' + (t === 100 ? 'primary' : 'go') + '" data-act="repair" data-target="' + t + ('">' + M('Réparer à ')) + t + ' % — ' + fmtInt(cost) + (M(' pièces') + '</button>'), 'wide');
    });
    if (!yard) h += ('<div class="note">' + M('La réparation prend du temps : le navire ne part pas avant la fin.') + '</div>');
    return h;
  }

  // Courtier maritime : ascenseur à cinq étages (neufs, occasions, reprise/vente, cotation, veille)
  function paperShip(m) {
    const sh = m.ship, noShip = !sh;
    const curModel = sh ? (GAMELIB.SHIPS.filter(function (s) { return s.id === sh.id; })[0] || GAMELIB.SHIPS[0]) : null;
    const floors = [['1', M('NEUFS')], ['2', M('OCCASION')], ['3', M('VENDRE')], ['4', M('TARIFS')], ['5', M('PRIX D\'HIER')]];
    let h = ('<h2>' + M('Acheter ou vendre un navire') + '</h2><div class="lift">') +
      floors.map(function (f) {
        return '<button data-floor="' + f[0] + '"' + (String(brokerFloor) === f[0] ? ' class="on"' : '') + '><b>' + f[0] + '</b>' + f[1] + '</button>';
      }).join('') + '</div>';
    if (noShip) h += ('<div class="note">' + M('Tu n\'as pas de navire : sans lui, tu ne peux rien transporter. Choisis-en un parmi les occasions (moins chères) ou les neufs.') + '</div>');
    else h += ('<div class="note">' + M('Flotte : ') + '<b>') + m.ships.length + M(' navire') + (m.ships.length > 1 ? 's' : '') + ('</b>' + M(' · navire actif : ') + '<b>') + esc(sh.name) + ('</b>' + M(' — état ') + '<b>') + sh.cond + (' %</b>' + M(' · cale ')) + m.cap + M(' t · vitesse ×') + m.speed.toFixed(2) + M(' · carburant ') + sh.fuelCap + (M(' unités · le courtier te le rachète ') + '<b>') + fmtInt(sh.tradeIn) + (M(' pièces') + '</b>' + M(' · valeur ')) + fmtInt(sh.value) + (M(' pièces.') + '</div>');
    if (brokerFloor <= 2) h += '<div class="note">' + M('Ton navire sera livré à quai à ') + '<b>' + esc(portName(m.trip || !m.port ? m.home : m.port)) + '</b>' + (m.trip ? M(', ton port d\'attache.') : '.') + '</div>';

    function deal(price) {
      const afford = m.money >= price;
      const label = afford ? M('Acheter — ') + fmtInt(price) + M(' pièces') : M('il manque ') + fmtInt(price - m.money) + M(' pièces');
      return { can: afford, label: label };
    }
    function spec(o) { return o.cap + M(' t · ') + Math.round(GAMELIB.KNOTS * o.speed) + M(' nœuds · un plein dure ') + Math.round(o.fuelCap / o.conso) + M(' jours · réservoir ') + o.fuelCap + M(' unités, brûle ') + o.conso + M('/jour'); }
    function row(o, ref, price) {
      const d = deal(price);
      const tags = o.neuf ? ('<span class="tag prod">' + M('neuf · état ')) + o.cond + ' %</span>' : ('<span class="tag dem">' + M('occasion · état ')) + o.cond + ' %</span>';
      return shipLine(o.id, o.cond, m.color, lineHtml(esc(o.name), tags, spec(o) + M(' · neuf ') + fmtInt(o.priceNew), fmtInt(price), 'high',
        d.can ? '<button class="go" data-act="buyship" data-ship="' + ref + '">' + esc(d.label) + '</button>' : why(esc(d.label)), 'wide'));
    }

    if (brokerFloor === 1) {
      h += ('<h3>' + M('Étage 1 — Navires neufs') + '</h3><div class="note">' + M('État 100 %, plein de carburant compris. Chaque achat ajoute un navire à ta flotte.') + '</div>');
      GAMELIB.SHIPS.forEach(function (s) {
        h += row({ id: s.id, name: s.name, cond: 100, neuf: true, cap: s.cap, speed: s.speed, fuelCap: s.fuelCap, conso: s.conso, priceNew: s.price }, 'neuf:' + s.id, s.price);
      });
    } else if (brokerFloor === 2) {
      h += ('<h3>' + M('Étage 2 — Occasions du jour') + '</h3><div class="note">' + M('Moins chers, mais plus ou moins usés : en dessous de 60 % d\'état, prévois une réparation. Les offres changent chaque jour.') + '</div>');
      (snap.market || []).forEach(function (o) { h += row(o, o.id, o.price); });
    } else if (brokerFloor === 3) {
      h += ('<h3>' + M('Étage 3 — Vendre ou rebaptiser un navire') + '</h3>');
      if (noShip) h += ('<div class="note">' + M('Tu n\'as pas de navire à vendre.') + '</div>');
      else {
        h += ('<div class="note">' + M('Le courtier rachète tes navires, entre 25 % du prix neuf (très abîmé) et 65 % (parfait état). Le réparer avant la vente fait monter l\'offre. Le navire doit être à quai.') + '</div>');
        m.ships.forEach(function (s, i) {
          const model = GAMELIB.SHIPS.filter(function (x) { return x.id === s.id; })[0] || GAMELIB.SHIPS[0];
          const no = s.trip ? M('en mer vers ') + portName(s.trip.to) + M(' : à vendre à l\'arrivée') : s.yard || s.bunker ? M('travaux à quai en cours') : s.unload ? M('déchargement en cours') : s.contract ? M('cargaison à bord : livre-la d\'abord') : s.time ? M('navire déjà loué') : '';
          const ask = sellAsk === s.uid && !no;
          h += shipLine(s.id, s.cond, m.color, lineHtml(esc(s.name), ('<span class="tag dem">' + M('état ')) + s.cond + ' %</span>',
            s.model + ' · ' + (no || M('à quai à ') + esc(portName(s.port))) + M(' · prix neuf ') + fmtInt(model.price), fmtInt(s.tradeIn), 'high',
            '<button data-rename="' + esc(s.uid) + ('">' + M('Rebaptiser') + '</button>') +
            (ask ? ('<button data-sellask="">' + M('Garder') + '</button>') : '') +
            (no ? '' : '<button class="sell" ' + (ask ? 'data-act="sellship" data-uid="' + esc(s.uid) + '"' : 'data-sellask="' + esc(s.uid) + '"') + '>' + (ask ? M('Confirmer la vente') : M('Vendre — ') + fmtInt(s.tradeIn) + M(' pièces')) + '</button>'), 'wide'));
        });
      }
    } else if (brokerFloor === 4) {
      h += ('<h3>' + M('Étage 4 — Prix des navires neufs') + '</h3><div class="note">' + M('Pour comparer les modèles, sans acheter.') + '</div>');
      GAMELIB.SHIPS.forEach(function (s) {
        h += shipLine(s.id, 100, m.color, lineHtml(esc(s.name), '', spec(s), fmtInt(s.price), 'high'));
      });
      h += ('<div class="note">' + M('Mieux un navire est entretenu, plus il garde de la valeur et avance vite. Chaque navire coûte aussi des frais chaque jour (voir le bureau).') + '</div>');
    } else {
      h += ('<h3>' + M('Étage 5 — Prix des jours passés') + '</h3><div class="note">' + M('Les occasions des jours précédents, comparées à aujourd\'hui : de quoi voir si les prix montent ou baissent.') + '</div>');
      const today = {};
      (snap.market || []).forEach(function (o) { today[o.id] = o; });
      let daysShown = 0;
      for (let k = 1; k <= 3; k++) {
        const d = snap.day - k;
        if (d < 1) continue;                 // le marché n'existe pas avant le jour 1
        daysShown++;
        h += ('<h3>' + M('Jour ')) + d + (k === 1 ? M(' (hier)') : '') + '</h3>';
        GAMELIB.marketFor(snap.seed, d).forEach(function (o) {
          const t = today[o.id], diff = t ? t.price - o.price : 0;
          const arrow = diff > 0 ? M('aujourd\'hui +') + fmtInt(diff) : diff < 0 ? M('aujourd\'hui −') + fmtInt(-diff) : M('aujourd\'hui égal');
          h += lineHtml(esc(o.name), '<span class="tag ' + (o.neuf ? 'prod' : 'dem') + ('">' + M('état ')) + o.cond + ' %</span>', M('prix ') + fmtInt(o.price) + ' · ' + arrow, '', '');
        });
      }
      if (!daysShown) h += ('<div class="note">' + M('Le marché vient d\'ouvrir : rien à comparer encore. Reviens demain.') + '</div>');
    }
    h += ('<div class="note">' + M('Achète quand tu veux, même en mer. Un navire se vend à quai, à l\'étage 3.') + '</div>');
    return h;
  }

  function officeRankHtml(m) {
    const n = PE.Offices.level(m.status), next = PE.Offices.LEVELS[n + 1];
    const name = [M('un local nu'), M('un bureau avec vue'), M('la direction'), M('le salon de l\'armateur')][n];
    return '<div class="note">' + M('Tes locaux : ') + '<b>' + name + '</b>' + (next ? M('. On déménage à ') + next + M(' points de réputation.') : '.') + '</div>';
  }
  // Bureau de la compagnie : comptes, compte d'exploitation, coûts d'exploitation, banque, pavillon, salon
  function paperOffice(m) {
    const f = m.fin || {}, atQuay = !m.trip && !!m.port;
    const D = (GAMELIB.DIFFS && GAMELIB.DIFFS[snap.diff]) || GAMELIB.DIFFS.expert;
    const age = m.lastOfficeAge || 0, late = age > D.theftDays * snap.dayMs;
    const pct = I18N.dec((D.interest * 100).toFixed(1)) + ' %';
    const net = f.freight + f.time + f.rescue + f.sales - f.fuel - f.repair - f.tugs - f.ships - f.opex - f.interest - f.theft + f.loanIn - f.repay + f.extra - f.spend + f.race - (f.agent || 0);
    const ledger = [
      [M('Cargaisons livrées'), f.freight], [M('Location de navires'), f.time], [M('Sauvetages'), f.rescue], [M('Ventes de navires'), f.sales],
      [M('Carburant'), -f.fuel], [M('Réparations et pannes'), -f.repair], [M('Remorqueurs'), -f.tugs],
      [M('Navires achetés'), -f.ships], [M('Frais quotidiens'), -f.opex], [M('Intérêts bancaires'), -f.interest], [M('Vols constatés'), -f.theft],
      [M('Emprunts reçus'), f.loanIn], [M('Remboursements'), -f.repay],
      [M('Télégrammes, passagers, assurances, divers'), f.extra], [M('Primes, réparations express, dons, amendes'), -f.spend], [M('Grandes affaires'), f.race], [M('Part de l\'agent'), -(f.agent || 0)],
    ];
    let h = ('<h2>' + M('Bureau — ')) + esc(m.company) + '</h2>' + officeRankHtml(m) +
      '<div class="line"><div class="lb wide"><button class="go" data-panel="ship">' + M('ACHETER OU VENDRE UN NAVIRE') + '</button></div></div>' +
      ('<div class="note">' + M('Port d\'attache : ') + '<b>') + esc(portName(m.home)) + ('</b>' + M(' · dernier contrôle des comptes : ')) + (age < 60000 ? M('à l\'instant') : M('il y a ') + fmtDur(age) + M('§après')) + '.' +
      (late ? (' <b>' + M('La caisse n\'est plus surveillée : des vols sont possibles chaque jour.') + '</b>') : '') + '</div>';
    if (age >= 60000) h += lineHtml(M('Vérifier les comptes'), '', M('en ') + esc(D.label) + M(', sans contrôle depuis plus de ') + D.theftDays + M(' jours, la caisse est pillée chaque jour'),
      null, '', '<button class="' + (late ? 'primary' : 'go') + ('" data-act="office">' + M('VÉRIFIER LES COMPTES') + '</button>'), 'wide');
    h += ('<h3>' + M('Fortune') + '</h3><div class="fortune" id="fortune"></div>');
    if (m.bust) h += '<div class="note warn">' + (m.ships.length ? M('Tes dettes dépassent ta caisse et ta flotte réunies, et la banque ne prête plus. Tu peux te battre, ou repartir de zéro.') : M('La compagnie n\'a plus de navire, et la banque ne prête pas assez pour en racheter un.')) + '</div>' + lineHtml(M('Faire faillite et recommencer'), '', (m.ships.length ? M('tous tes navires sont saisis, ') : '') + M('dettes effacées, nouvel argent de départ, −20 de réputation'), null, '', '<button class="go" data-act="bust">' + (bustAsk ? M('Confirmer') : M('Repartir')) + '</button>', 'wide');
    if (m.ships.length) h += ('<h3>' + M('Ton agent à terre') + '</h3><div class="note">' + M('Pour les semaines où tu ne passes pas. ')) + AGENT_TXT + '</div>' + m.ships.map(agentLine).join('');
    if (m.ships.length) h += ('<h3>' + M('Équipage') + '</h3><div class="note">' + M('Le moral suit la paie, jour après jour. Les rats, une coque fatiguée, les semaines en mer, le gros temps et la caisse vide le font tomber. Content, l\'équipage entretient la coque ; mécontent, il se bat, fait grève ou déserte.') + '</div>') + m.ships.map(crewLine).join('');
    h += ('<h3>' + M('Comptes') + '</h3><table class="ledger">') +
      ('<tr><td>' + M('Caisse') + '</td><td>') + fmtInt(m.money) + (M(' pièces') + '</td></tr>') +
      ('<tr><td>' + M('Valeur de la flotte') + '</td><td>') + fmtInt((m.ships || []).reduce(function (a, s) { return a + s.value; }, 0)) + (M(' pièces') + '</td></tr>') +
      ('<tr><td>' + M('Dette à la banque') + '</td><td>') + (m.debt > 0 ? '− ' + fmtInt(m.debt) : '0') + (M(' pièces') + '</td></tr>') +
      ('<tr class="tot"><td>' + M('Fortune (ce que vaut ta compagnie)') + '</td><td>') + fmtInt(m.assets) + (M(' pièces') + '</td></tr>') +
      ('<tr><td>' + M('Réputation') + '</td><td>') + m.status + M(' points (ports ') + m.ports + M(' · accostés sans remorqueurs&nbsp;') + (m.mastered ? m.mastered.length : 0) + ')</td></tr></table>';
    if (m.wrecks && m.wrecks.length) h += ('<h3>' + M('Navires perdus') + '</h3>') + m.wrecks.slice().reverse().map(function (w) { return lineHtml(esc(w.name), '', M('entre ') + esc(portName(w.from)) + M(' et ') + esc(portName(w.to)) + ' · ' + esc(w.text), null, '', '<button class="go" data-wreck="' + w.at + ('">' + M('Revoir') + '</button>'), 'wide'); }).join('');
    h += ('<h3>' + M('D\'où vient et où part l\'argent') + '</h3><table class="ledger">') +
      ledger.filter(function (r) { return r[1] !== 0; }).map(function (r) {
        return '<tr><td>' + r[0] + '</td><td class="' + (r[1] > 0 ? 'in' : 'out') + '">' + (r[1] > 0 ? '+' : '−') + ' ' + fmtInt(Math.abs(r[1])) + '</td></tr>';
      }).join('') +
      ('<tr class="tot"><td>' + M('Total') + '</td><td class="') + (net >= 0 ? 'in' : 'out') + '">' + (net >= 0 ? '+' : '−') + ' ' + fmtInt(Math.abs(net)) + '</td></tr></table>' +
      ('<div class="note">' + M('Une cargaison est payée une fois déchargée, une location à la fin du contrat. La banque prend chaque jour des intérêts de ')) + pct + (M(' sur la dette.') + '</div>');
    const opexDay = (m.ships || []).reduce(function (a, s) { return a + (s.opex || 0); }, 0);
    h += ('<h3>' + M('Frais quotidiens') + '</h3><div class="note">' + M('Port d\'attache : ')) + esc(portName(m.home)) + M(' : ×') + I18N.dec((m.flagFactor || 1).toFixed(2)) + M(' sur les frais (taxes, gestion, sécurité). Les salaires s\'y ajoutent ; tout est retiré de la caisse chaque jour.') +
      (m.ships && m.ships.length ? (M(' Total : ') + '<b>') + fmtInt(opexDay) + (M(' pièces par jour') + '</b>.') : '') + '</div>';
    (m.ships || []).forEach(function (s) {
      h += lineHtml(esc(s.name), s.laidUp ? ('<span class="tag dem">' + M('au repos') + '</span>') : '', M('état ') + s.cond + ' %', fmtInt(s.opex) + M('/jour'), '');
    });
    h += ('<h3>' + M('Banque') + '</h3>') +
      ('<div class="note">' + M('Dette : ') + '<b>') + fmtInt(m.debt) + ('</b>' + M(' pièces · tu peux encore emprunter : ') + '<b>') + fmtInt(m.credit) + ('</b>' + M(' pièces · intérêts : ')) + pct + (M(' par jour.') + '</div>');
    if (!atQuay) h += ('<div class="note">' + M('La banque ne reçoit qu\'à quai : pour emprunter ou rembourser, attends que le navire soit au port.') + '</div>');
    const amtLoan = Math.min(5000, m.credit), amtRepay = Math.min(m.debt, Math.floor(m.money));
    h += lineHtml(M('Emprunter'), '', amtLoan > 0 ? M('tu rembourses quand tu veux, avec des intérêts chaque jour. Maximum : ') + fmtInt(m.credit) + M(' pièces') : M('la banque ne prête plus rien pour l\'instant'), amtLoan > 0 ? '+' + fmtInt(amtLoan) : null, 'low',
      !(atQuay && amtLoan > 0) ? '' : '<button class="go" data-act="loan" data-amount="' + amtLoan + ('">' + M('Emprunter ')) + fmtInt(amtLoan) + '</button>', 'wide');
    if (m.debt > 0) h += lineHtml(M('Rembourser'), '', amtRepay > 0 ? M('sur une dette de ') + fmtInt(m.debt) + M(' pièces') : M('pas assez de pièces en caisse'), amtRepay > 0 ? '−' + fmtInt(amtRepay) : null, 'high',
      !(atQuay && amtRepay > 0) ? '' : '<button class="go" data-act="repay" data-amount="' + amtRepay + ('">' + M('Rembourser ')) + fmtInt(amtRepay) + '</button>', 'wide');
    h += ('<h3>' + M('Port d\'attache') + '</h3>') +
      ('<div class="note">' + M('Port d\'attache : ') + '<b>') + esc(portName(m.home)) + ('</b>' + M(' (coûts ×')) + I18N.dec((m.flagFactor || 1).toFixed(2)) + M('). Il fixe tes taxes : plus le chiffre est petit, moins tes navires coûtent chaque jour. En changer coûte ') + fmtInt(GAMELIB.FLAG_FEE) + (M(' pièces et se fait sur place, quand ton navire est dans le nouveau port.') + '</div>');
    if (m.port && m.port !== m.home) {
      const nf = GAMELIB.flagFactor(m.port) || 1;
      h += lineHtml(M('Déménager la compagnie à ') + esc(portName(m.port)), '', M('coûts ×') + I18N.dec(nf.toFixed(2)) + M(' au lieu de ×') + I18N.dec((m.flagFactor || 1).toFixed(2)) + M(' · frais ') + fmtInt(GAMELIB.FLAG_FEE) + M(' pièces'), '−' + fmtInt(GAMELIB.FLAG_FEE), 'high',
        !atQuay ? '' : m.money < GAMELIB.FLAG_FEE ? why(M('il manque ') + fmtInt(GAMELIB.FLAG_FEE - m.money) + M(' pièces')) : '<button class="go" data-act="homeport" data-port="' + m.port + ('">' + M('Déménager ici') + '</button>'), 'wide');
    }
    h += ('<h3>' + M('Partie') + '</h3><div class="note">' + M('Difficulté : ') + '<b>') + esc(snap.diffLabel || M('Normal')) + ('</b>' + M(' · durée : ')) + (snap.minutes ? fmtInt(snap.minutes) + M(' minutes') + (snap.endAt ? M(' — reste ') + fmtDur(snap.endAt - localNow()) : '') : M('illimitée')) + ' · ' + snap.players.length + M(' capitaine') + (snap.players.length > 1 ? 's' : '') + '</div>';
    return h;
  }

  function paperCrew(m) {
    const ranked = snap.players.slice().sort(function (a, b) { return b.status - a.status || b.assets - a.assets; });
    let h = ('<h2>' + M('Classement') + '</h2><div class="note">') + snap.players.length + M(' capitaine') + (snap.players.length > 1 ? 's' : '') + M(' dans la partie « ') + esc(salon) + (M(' ». Le premier est celui qui a la meilleure réputation : 10 points par nouveau port visité, et 1 point par 4 000 pièces de fortune.') + '</div>');
    ranked.forEach(function (q, i) {
      const who = q.company + ' — ' + q.name + (q.id === myId ? M(' (toi)') : '');
      let st;
      if (q.trip) st = M('en mer → ') + portName(q.trip.to);
      else if (!q.ship) st = M('sans navire, à ') + portName(q.port);
      else st = M('à quai · ') + portName(q.port);
      const em = q.emote ? ' · ' + (GAMELIB.EMOTES[q.emote.k] || '') : '';
      h += '<div class="line' + (q.online ? '' : ' off') + '"><span class="ln" style="min-width:18px">' + (i + 1) + '.</span><span class="dot" style="background:' + q.color + '"></span>' +
        '<div class="lt"><span class="ln">' + esc(who) + ('</span><span class="ls">' + M('réputation ')) + q.status + M(' · fortune ') + fmtInt(q.assets) + M(' · ports ') + q.ports + (q.mastered && q.mastered.length ? M(' (accostés sans remorqueurs ') + q.mastered.length + ')' : '') + ' · ' + esc(st) + em + '</span></div>' +
        '<div class="lp" style="min-width:34px">' + q.status + '</div></div>';
    });
    h += ('<h3>' + M('Journal') + '</h3>');
    for (let i = snap.log.length - 1; i >= 0; i--) {
      const e = snap.log[i];
      h += '<div class="logline k-' + e.kind + ('"><span class="d">' + M('J')) + e.day + '</span>' +
        (e.color && e.kind !== 'chat' ? '<span style="color:' + e.color + '">' + esc(e.who) + (M(' : ') + '</span>') : '') +
        (e.kind === 'chat' ? '<span style="color:' + e.color + '">' + esc(e.who) + '</span> — ' : '') + esc(e.text) + '</div>';
    }
    return h;
  }

  function paperSigOf(m, eff) {
    if (!m) return '';
    if (eff === 'settings') return 'settings;' + notif + ';' + m.id + ';' + (snap.dayMs >= 86400000);
    const parts = [eff, m.id, snap.day, snap.seed, m.port, m.lastActionDay, m.money, m.cap, m.status, m.assets];
    parts.push(m.debt, m.credit, m.home, Math.floor((m.lastOfficeAge || 0) / 10000), JSON.stringify(m.fin || {}), eff === 'ship' ? brokerFloor : 0);
    parts.push(m.active, m.timeOffer ? m.timeOffer.id : '-', (m.mastered || []).length, snap.over ? 1 : 0, snap.diff, m.flagFactor || 0, m.ports, pendingSail && pendingSail.out ? pendingSail.uid + pendingSail.to : 0, m.trip && m.trip.plan ? m.trip.plan.knots : 0, m.trip && m.trip.ev ? m.trip.ev.id + m.trip.ev.at + Math.floor(localNow() / 60000) : 0, m.ship && m.ship.contra ? m.ship.contra.kind : m.smuggle ? m.smuggle.id : '', m.heat || 0);
    parts.push((m.ships || []).map(function (s) {
      return [s.uid, s.id, s.cond, s.pay, s.morale, s.agent ? 1 : 0, s.stuck ? s.stuck.k : 0, Math.floor(s.fuel), s.laidUp ? 1 : 0, s.port || '', quayTxt(s), s.rats ? 1 : 0, s.quarantine ? 1 : 0,
        s.trip ? Math.floor(20 * GAMELIB.progress(s.trip, localNow())) + s.trip.to + s.trip.t1 : '',
        s.contract ? JSON.stringify(s.contract) : '', JSON.stringify(s.pax || []), s.time ? s.time.left + ':' + s.time.paid : '', s.lastActionDay, s.trips || 0].join('|');
    }).join(';'));
    parts.push(m.contract ? JSON.stringify(m.contract) : 'noc');
    (snap.market || []).forEach(function (o) { parts.push(o.id + o.cond + o.price); });
    if (m.trip) parts.push(m.trip.to, m.trip.from, m.trip.t1, m.trip.told ? 1 : 0, m.trip.enter ? 1 : 0, m.trip.ice ? (m.trip.ice.done ? 2 : 1) + ':' + m.trip.ice.hits : 0, m.trip.shoal ? (m.trip.shoal.done ? 2 : 1) + ':' + m.trip.shoal.zone : 0);
    snap.players.forEach(function (p) {
      let w;
      if (p.trip) w = Math.floor(GAMELIB.progress(p.trip, localNow()) * 20);
      else w = p.port;
      parts.push(p.id + ':' + w + ':' + p.money + ':' + (p.online ? 1 : 0) + ':' + (p.emote ? p.emote.k + ':' + Math.ceil((localNow() - p.emote.t) / 1000) : '') + ':' + p.status + ':' + (p.ships ? p.ships.length : 0));
    });
    parts.push(snap.log.length ? snap.log[snap.log.length - 1].id : 0, (m.wrecks || []).length);
    parts.push(JSON.stringify(m.daily || []), snap.race && snap.race.winner ? snap.race.winner.name : '', eff === 'today' ? Math.floor(dayLeft() / 60000) : 0);
    return parts.join(';');
  }

  function renderPaper(m) {
    if (!m) { $('paper').innerHTML = ''; return; }
    const eff = effPanel(m);
    $('radio').classList.toggle('on', eff === 'crew' && snap.players.length > 1);
    const sig = paperSigOf(m, eff);
    if (sig === paperSig) return;
    paperSig = sig;
    let h;
    if (eff === 'today') h = paperToday(m);
    else if (eff === 'settings') h = paperSettings();
    else if (eff === 'freight' && m.port) h = paperFreight(m);
    else if (eff === 'sail') h = paperSail(m);
    else if (eff === 'fuel') h = paperFuel(m);
    else if (eff === 'repair') h = paperRepair(m);
    else if (eff === 'ship') h = paperShip(m);
    else if (eff === 'office') h = paperOffice(m);
    else if (eff === 'crew') h = paperCrew(m);
    else if (eff === 'hands' && m.ship) h = paperHands(m);
    else if (eff === 'sea' && m.trip) h = paperSea(m);
    else h = ('<h2>' + M('Cabine') + '</h2><div class="note">' + M('Choisis un ordre sur le presse-papiers.') + '</div>');
    const el = $('paper');
    const st = el.scrollTop;
    const samePanel = eff === paperEff;
    paperEff = eff;
    el.innerHTML = h;
    el.scrollTop = samePanel ? st : 0;   // un changement de panneau repart du haut (sinon le titre reste masqué)
    const rat = $('rat-cv');
    if (rat) drawRat(rat);
    drawGauges(el);
    if (eff === 'office') loadFortune(m);
    el.querySelectorAll('.shipcv').forEach(function (c) { PE.Ship.portrait(c, c.getAttribute('data-model'), c.getAttribute('data-color'), Number(c.getAttribute('data-cond'))); });
  }

  // ---------- fortune : la courbe des actifs nets, un point par jour et la valeur du moment
  let fortune = null, fortuneKey = '', fortuneAll = true;
  function loadFortune(m) {
    drawFortune(m);
    const key = salon + '|' + m.id + '|' + snap.day;
    if (fortuneKey === key) return;
    fortuneKey = key;
    act('history', {}, function (out) { if (out.ok) { fortune = out.hist; drawFortune(me()); } else fortuneKey = ''; });
  }
  function drawFortune(m) {
    const box = $('fortune'); if (!box || !m) return;
    PE.Fortune.mount(box, { hist: fortune, day: snap.day, now: snap.day + 1 - dayLeft() / snap.dayMs, value: m.assets, all: fortuneAll });
  }

  function buildPins() {
    if (pinsBuilt) return;
    pinsBuilt = true;
    const wrap = $('pins'), K = PE.Chart.K, SW = PE.Chart.SW, SH = PE.Chart.SH;
    WORLD.PORTS.forEach(function (p) {
      const d = document.createElement('div');
      d.className = 'pin ' + p.lab[2];
      d.textContent = p.name;
      d.style.left = ((p.x * K + p.lab[0] * 2) / SW * 100) + '%';
      d.style.top = ((p.y * K + p.lab[1] * 2) / SH * 100) + '%';
      wrap.appendChild(d);
    });
  }

  // où sont les noms des ports, dans le repère de la carte : les navires à quai se dessinent à côté
  function pinBoxes() {
    const o = $('chart').getBoundingClientRect(), k = PE.Chart.SW / (o.width || 1);
    return Array.prototype.map.call($('pins').children, function (d) { const r = d.getBoundingClientRect(); return [(r.left - o.left) * k, (r.top - o.top) * k, (r.right - o.left) * k, (r.bottom - o.top) * k]; });
  }

  function renderMapInfo(m) {
    if (!m) { $('map-info').innerHTML = ''; return; }
    const s = focusShip(m), a = lastActor(m), seen = a ? a.uid + ':' + a.actAt : '';
    // une action nouvelle : la carte la suit
    if (seen !== mapSeen) { mapSeen = seen; mapFocus = null; lastC = 0; if (view === 'map') centerMap(); }
    renderMapFleet(m);
    let where;
    if (!s) where = M('Sans navire : tu apparaîtras sur la carte quand tu en auras acheté un.');
    else if (!s.trip) where = s.name + ' · ' + M('À quai à ') + portName(s.port);
    else where = s.name + ' · ' + M('En mer vers ') + portName(s.trip.to) + ' (' + fmtDur(etaOf(s.trip) - localNow()) + ')';
    $('map-info').innerHTML = ('<h3>' + M('Ta position') + '</h3><div>') + esc(where) + '</div>' +
      '<div class="dim">' + ($('mapwrap').scrollWidth > $('mapwrap').clientWidth ? M('Fais glisser la carte de gauche à droite. Touche un navire de la liste pour t\'y rendre. ') : '') + (M('Un bateau dessiné est en mer ; les tiens sont cerclés de blanc. À quai, ton fanion est planté sur le port, et les pastilles de couleur sont les navires des autres joueurs ; les pointillés, les routes maritimes ; les cercles dorés, les 28 ports. Les zones hachurées sont sous tension : jaune, prudence ; rouge, crise ou conflit.') + '</div>');
  }

  function renderMapFleet(m) {
    const el = $('map-fleet'), cur = focusShip(m);
    const html = (m.ships || []).map(function (s) {
      const where = s.trip ? (s.trip.enter ? M('devant le port de ') : M('en mer → ')) + portName(s.trip.to) : M('à quai · ') + portName(s.port);
      return '<button data-focus="' + esc(s.uid) + '"' + (cur && cur.uid === s.uid ? ' class="on"' : '') + '><b>' + esc(s.name) + '</b><i>' + esc(where) + '</i></button>';
    }).join('');
    if (html !== mapFleetSig) { mapFleetSig = html; el.innerHTML = html; }
  }

  // ---------- manœuvre de port (pilotage) : 'in' = accoster, 'out' = sortir du port avant d'appareiller
  function sendPendingSail() {
    const ps = pendingSail; pendingSail = null;
    if (ps) act('sail', { to: ps.to, knots: ps.kn, cover: coverOn });
    coverOn = false;
  }
  function openPilot(mode) {
    if (!PE.Pilot) { toast(M('Pilotage indisponible.')); return; }
    mode = mode === 'out' ? 'out' : 'in';
    const m = me(), sh = m && m.ship;
    pilotMode = mode;
    const port = mode === 'out' ? (m && m.port) : (sh && sh.trip && sh.trip.to);
    pilotSt = PE.Pilot.create(mode, { thruster: !!(sh && sh.thruster), model: sh && sh.id, color: m && m.color, cond: sh && sh.cond, port: port });
    pilotInp = { fwd: false, back: false, left: false, right: false, tl: false, tr: false }; pilotDone = false; pilotLast = 0;
    pilotSteps = []; pilotAcc = 0;
    $('pilot').classList.add('on');
    $('pilot-title').textContent = mode === 'out' ? M('SORTIE DU PORT') : M('ENTRÉE AU PORT');
    $('pilot-msg').textContent = mode === 'out'
      ? M('Éloigne-toi du quai et sors du port par le cadre bleu, vers le bas. La marche arrière est permise.')
      : M('Entre dans le port : passe par la bouche du port, puis garer le navire dans la zone bleue, à l\'arrêt, nez dans le sens de la flèche.');
    const pquit = $('pilot-quit'); if (pquit) pquit.textContent = mode === 'out' ? M('RESTER À QUAI') : M('ABANDONNER — REMORQUEURS');
    const th = $('pilot-thruster'); if (th) th.classList.toggle('on', !!(sh && sh.thruster));
    const tug = $('pilot-tug'), can = !!(m && m.money >= PE.Pilot.TUG_FEE);
    if (tug) { tug.hidden = !can; tug.textContent = M('REMORQUEURS (') + PE.Pilot.TUG_FEE + M(' pièces)'); }
    document.querySelectorAll('#pilot [data-pk]').forEach(function (b) { b.classList.remove('down'); });
  }
  function closePilot() {
    pilotSt = null; pilotInp = null; pilotDone = false;
    $('pilot').classList.remove('on');
    document.querySelectorAll('#pilot [data-pk]').forEach(function (b) { b.classList.remove('down'); });
  }

  // ---------- sauvetage en mer (un radeau dérive : même vitesse et même cap que lui, à portée)
  function rescueMessage(st) {
    if (st.over) return st.msg;
    const capT = st.cap === '<' ? M('tourne à gauche (◀ GAUCHE)') : st.cap === '>' ? M('tourne à droite (DROITE ▶)') : (st.inRange ? M('même direction que le radeau') : M('droit sur le radeau'));
    const vitT = st.vit === '+' ? M('accélère (▲ EN AVANT)') : st.vit === '-' ? M('ralentis (▼ ARRIÈRE)') : (st.inRange ? M('même vitesse que le radeau') : M('tiens l\'allure'));
    if (!st.inRange) return M('Approche le radeau : ') + capT + ' · ' + vitT + M(' · radeau à ') + st.dist + ' m.';
    return M('Auprès du radeau : ') + capT + ' · ' + vitT + M(' · repêchage ') + I18N.dec(Math.max(0, Math.min(1, st.hold / PE.Rescue.HOLD)).toFixed(1)) + '/' + I18N.dec(PE.Rescue.HOLD) + ' s.';
  }
  // ---------- naufrage : la scène s'ouvre d'elle-même la première fois, puis se revoit depuis le bureau
  let wreckOn = null, wreckT0 = 0, wreckLast = 0;
  function openWreck(w) {
    const m = me(); if (!w || !PE.Wreck || !m) return;
    const d = new Date(w.at), date = snap.dayMs === 86400000 ? M('le ') + d.toLocaleDateString(I18N.locale(), { day: 'numeric', month: 'long' }) + ' ' + (d.getFullYear() - 40) : M('jour ') + (1 + Math.floor((w.at - snap.epoch) / snap.dayMs));
    wreckOn = { model: w.model, color: m.color, bft: w.bft, who: w.name + ', ' + m.company, where: M('perdu entre ') + portName(w.from) + M(' et ') + portName(w.to) + ', ' + date };
    wreckT0 = Date.now(); wreckLast = 0;
    $('wreck-title').textContent = M('NAUFRAGE : ') + w.name.toUpperCase();
    $('wreck-msg').textContent = w.text + (w.cargo ? ' ' + w.cargo + M(' au fond.') : '') + M(' L\'assurance verse ') + fmtInt(w.pay) + M(' pièces') + (w.unfit ? M(', la moitié seulement : il était parti à ') + w.unfit + M(' % d\'état.') : '.');
    $('wreck').classList.add('on');
    ls('pe.wreck', String(Math.max(Number(ls('pe.wreck')) || 0, w.at)));
  }
  function closeWreck() { wreckOn = null; $('wreck').classList.remove('on'); }
  function openRescue() {
    if (!PE.Rescue) { toast(M('Sauvetage indisponible.')); return; }
    rescueSt = PE.Rescue.create(); rescueInp = { fwd: false, back: false, left: false, right: false }; rescueDone = false; rescueLast = 0;
    rescueSteps = []; rescueAcc = 0;
    $('rescue').classList.add('on');
    $('rescue-clock').textContent = PE.Rescue.LIMIT + M(' s');
    $('rescue-msg').textContent = M('Approche le radeau, puis avance à sa vitesse et dans sa direction pour le repêcher.');
    document.querySelectorAll('#rescue [data-rk]').forEach(function (b) { b.classList.remove('down'); });
  }
  function closeRescue() {
    rescueSt = null; rescueInp = null; rescueDone = false;
    $('rescue').classList.remove('on');
    document.querySelectorAll('#rescue [data-rk]').forEach(function (b) { b.classList.remove('down'); });
  }

  // ---------- champs de mer (glaces, hauts-fonds) : pilotage vu de dessus, annoncé à mi-traversée
  function fieldHint(F) {
    const st = F.st;
    if (st.over) return st.msg;
    return F.hint + (st.kind === 'ice' ? M(' · chocs ') + st.hits + '/' + PE.Field.MAX_HITS : '') + ' · ' +
      (st.twin ? M('ce navire tourne même à l\'arrêt') : M('plus le navire est gros, plus la passe est étroite')) + '.';
  }
  function openField(kind) {
    const F = FIELDS[kind], m = me(), sh = m && m.ship, tr = m && m.trip, f = tr && tr[kind];
    if (!PE.Field) { toast(M('Pilotage indisponible.')); return; }
    if (!m || !sh || !f || f.done) { toast(kind === 'ice' ? M('Pas de champ d\'icebergs en vue.') : M('Pas de bancs de sable en vue.')); return; }
    F.inp = { fwd: false, back: false, left: false, right: false }; F.done = false; F.last = 0;
    F.steps = []; F.acc = 0;
    $(kind).classList.add('on');
    $(kind + '-title').textContent = F.label + ' — ' + sh.name.toUpperCase();
    $(kind + '-msg').textContent = M('Tu prends les commandes…');
    document.querySelectorAll('#' + kind + ' [data-' + F.key + ']').forEach(function (b) { b.classList.remove('down'); });
    // le serveur tire le champ (graine) et dit que le navire l'attend devant le champ (revue C2)
    act(kind, { start: true }, function (out) {
      if (!out || !out.ok) { toast((out && out.error) || M('Pilotage indisponible.')); closeField(kind); return; }
      F.st = PE.Field.create({ kind: F.engine, model: sh.id,   // genre du moteur : 'ice' ou 'sand' (l'action serveur s'appelle 'shoal')
        cls: m.cls, color: m.color, cond: sh.cond, seed: out.seed });
      $(kind + '-msg').textContent = fieldHint(F);
      const tug = $(kind + '-tug'), can = m.money >= GAMELIB.TUG_FEE;
      tug.hidden = !can; tug.textContent = M('REMORQUEURS (') + GAMELIB.TUG_FEE + M(' pièces)');
    });
  }
  function closeField(kind) {
    const F = FIELDS[kind];
    F.st = null; F.inp = null; F.done = false;
    $(kind).classList.remove('on');
    document.querySelectorAll('#' + kind + ' [data-' + F.key + ']').forEach(function (b) { b.classList.remove('down'); });
  }

  // ce que l'on voit du large : une côte à moins de 20 milles, des icebergs au nord de 60° N, sinon l'horizon seul
  let sight = { at: 0 };
  function sightOf(tr, now) {
    if (!tr) return { cold: false, coast: true };   // on vient de larguer les amarres
    if (sight.k !== tr.t1 + tr.to || now - sight.at > 60000) {
      const q = WORLD.pointAt(tr.pts, GAMELIB.progress(tr, now));
      sight = { k: tr.t1 + tr.to, at: now, coast: LAND.coastNear(q[0], q[1], 20), cold: GAMELIB.icyPts([q]) };
    }
    return sight;
  }

  // ---------- boucle d'animation
  function frame() {
    const now = localNow(), t = now / 1000;
    const m = snap ? me() : null;
    if (m && view === 'port' && now - lastH > 120) {
      lastH = now;
      if (!hCtx) hCtx = $('harbor').getContext('2d', { willReadFrequently: true });
      const hour = localSky(m, now).sky;
      drawPlate(m, hour);
      if (m.port && !(pendingSail && pendingSail.out && m.ship && pendingSail.uid === m.ship.uid)) {
        // on regarde par le hublot de son propre navire : seuls ceux des autres se voient
        const here = snap.players.filter(function (x) { return x.id !== myId && x.port === m.port && x.ship; }).map(function (x) { return { name: x.name, color: x.color, model: x.ship.id, cond: x.ship.cond }; });
        PE.Harbor.draw(hCtx, m.port, here, t, hour, localWx(m));
      } else { const v = sightOf(m.trip, now); PE.Harbor.sea(hCtx, t, hour, v.cold, v.coast, localWx(m)); }
    }
    if (!$('join').classList.contains('off') && now - lastH > 120) {
      lastH = now;
      if (!tCtx) tCtx = $('title-cv').getContext('2d', { willReadFrequently: true });
      PE.Harbor.title(tCtx, t);
    }
    if (snap && view === 'map' && now - lastC > 900) {
      lastC = now;
      if (!cCtx) { cCtx = $('chart').getContext('2d'); buildPins(); }
      const f = m && focusShip(m);
      PE.Chart.draw(cCtx, snap, myId, now, pinBoxes(), f && f.uid);
    }
    if (pilotSt) {
      const dt = Math.min(0.05, (now - (pilotLast || now)) / 1000); pilotLast = now;
      if (!pilotSt.over) {
        // pas fixes : le serveur rejoue exactement les mêmes entrées (revue C2)
        pilotAcc += dt;
        let guard = 0;
        while (pilotAcc >= PE.Pilot.DT && guard++ < 8) {
          pilotAcc -= PE.Pilot.DT;
          pilotSteps.push(PE.Pilot.maskOf(pilotInp));
          PE.Pilot.update(pilotSt, pilotInp, PE.Pilot.DT);
          if (pilotSt.over) { pilotAcc = 0; break; }
        }
      }
      try { PE.Pilot.draw($('pilot-cv').getContext('2d'), pilotSt, t, pilotInp); } catch (err) {}
      $('pilot-clock').textContent = Math.max(0, Math.ceil(PE.Pilot.LIMIT - pilotSt.t)) + M(' s');
      if (pilotSt.msg) $('pilot-msg').textContent = pilotSt.msg;
      if (pilotSt.over && !pilotDone) {
        pilotDone = true;
        const st = pilotSt, mode = pilotMode;
        // la destination est envoyée au serveur : il vérifie que le départ est possible
        // avant de faire payer les remorqueurs (revue M1)
        const dest = (mode === 'out' && pendingSail) ? pendingSail : null;
        const extra = dest ? { to: dest.to } : {};
        // on envoie la trace des entrées, pas le résultat : le serveur rejoue et tranche (revue C2)
        const steps = PE.Pilot.rleOf(pilotSteps);
        act('pilot', Object.assign({ mode: mode, steps: steps }, extra), function (out) {
          if (!out || !out.ok) {
            // pas de fonds pour les remorqueurs : il faut reprendre la barre
            if (out && out.retry) {
              $('pilot-msg').textContent = out.error;
              setTimeout(function () { if (pilotSt === st) openPilot(mode); }, 1700);
            }
            return;
          }
          if (out.fee) $('pilot-msg').textContent = M('Les remorqueurs prennent le relais (') + out.fee + M(' pièces).');
          // sorti du port : l'écran de haute mer demande la vitesse, puis on met le cap
          if (mode === 'out' && pendingSail) { pendingSail.out = true; panel = 'sail'; paperSig = ''; render(); showPaperTop(); }
        });
        setTimeout(function () { if (pilotSt === st) closePilot(); }, 1400);
      }
    }
    if (wreckOn && now - wreckLast > 70) {
      wreckLast = now;
      const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;   // animations refusées : une image fixe
      try { PE.Wreck.draw($('wreck-cv').getContext('2d', { willReadFrequently: true }), wreckOn, still ? 9.4 : (Date.now() - wreckT0) / 1000, 19.2); } catch (err) {}
    }
    if (m && !wreckOn && !pilotSt && !rescueSt && m.wrecks && m.wrecks.length) { const w = m.wrecks[m.wrecks.length - 1]; if (w.at > (Number(ls('pe.wreck')) || 0)) openWreck(w); }
    if (rescueSt) {
      const mr = snap ? me() : null;
      const rs = rescueSt;
      if (mr && (!mr.trip || mr.trip.rescueDone) && !rescueDone) {
        closeRescue();   // le navire est arrivé ou le radeau est déjà repêché
      } else {
        const dt = Math.min(0.05, (now - (rescueLast || now)) / 1000); rescueLast = now;
        if (!rs.over) {
          // pas fixes : le serveur rejoue exactement les mêmes entrées (revue C2)
          rescueAcc += dt;
          let guard = 0;
          while (rescueAcc >= PE.Rescue.DT && guard++ < 8) {
            rescueAcc -= PE.Rescue.DT;
            rescueSteps.push(PE.Rescue.maskOf(rescueInp));
            PE.Rescue.update(rs, rescueInp, PE.Rescue.DT);
            if (rs.over) { rescueAcc = 0; break; }
          }
        }
        try { PE.Rescue.draw($('rescue-cv').getContext('2d'), rs, t); } catch (err) {}
        $('rescue-clock').textContent = Math.max(0, Math.ceil(PE.Rescue.LIMIT - rs.t)) + M(' s');
        const msgEl = $('rescue-msg');
        msgEl.setAttribute('data-cap', rs.over ? '=' : rs.cap); msgEl.setAttribute('data-vit', rs.over ? '=' : rs.vit); msgEl.setAttribute('data-dist', String(rs.dist || 0));
        msgEl.textContent = rescueMessage(rs);
        if (rs.over && !rescueDone) {
          rescueDone = true;
          act('rescue', { steps: PE.Rescue.rleOf(rescueSteps) });
          setTimeout(function () { if (rescueSt === rs) closeRescue(); }, 1700);
        }
      }
    }
    for (const kind in FIELDS) {
      const F = FIELDS[kind];
      if (!F.st) continue;
      const mi = snap ? me() : null, is = F.st;
      if (mi && (!mi.trip || !mi.trip[kind] || mi.trip[kind].done) && !F.done) {
        closeField(kind);   // le champ est passé (remorqueurs, arrivée)
        continue;
      }
      const dt = Math.min(0.05, (now - (F.last || now)) / 1000); F.last = now;
      if (!is.over) {
        // pas fixes : le serveur rejoue exactement les mêmes entrées (revue C2)
        F.acc += dt;
        let guard = 0;
        while (F.acc >= PE.Field.DT && guard++ < 8) {
          F.acc -= PE.Field.DT;
          F.steps.push(PE.Field.maskOf(F.inp));
          PE.Field.update(is, F.inp, PE.Field.DT);
          if (is.over) { F.acc = 0; break; }
        }
      }
      try { PE.Field.draw($(kind + '-cv').getContext('2d'), is, t); } catch (err) {}
      $(kind + '-clock').textContent = Math.max(0, Math.ceil(PE.Field.LIMIT - is.t)) + M(' s');
      $(kind + '-msg').textContent = fieldHint(F);
      if (is.over && !F.done) {
        F.done = true;
        act(kind, { steps: PE.Field.rleOf(F.steps) }, function (out) {
          if (out.ok) setTimeout(function () { if (F.st === is) closeField(kind); }, 1500);
          else {
            // pas de fonds pour les remorqueurs : on reprend la barre, sur un autre champ
            $(kind + '-msg').textContent = out.error || M('Tu dois recommencer toi-même.');
            setTimeout(function () { if (F.st === is) { F.tries++; openField(kind); } }, 1900);
          }
        });
      }
    }
    if (snap && now - lastTick > 1000) {
      lastTick = now; renderHud(m);
      // un champ en vue : on prévient le capitaine
      const tr = m && m.trip;
      if (tr && tr.told) for (const kind in FIELDS) {
        const f = tr[kind], F = FIELDS[kind];
        if (f && !f.done && F.toastFor !== (tr.at || tr.t0)) {
          F.toastFor = tr.at || tr.t0;
          toast(kind === 'ice' ? M('Icebergs en vue : pilote toi-même ou paie des remorqueurs.') : M('Bancs de sable en vue (') + f.zone + M(') : pilote toi-même ou paie des remorqueurs.'));
        }
      }
      if (tr && tr.enter && enterToastFor !== (tr.at || tr.t0)) {
        enterToastFor = tr.at || tr.t0;
        toast(M('Le navire est à l\'entrée du port de ') + portName(tr.to) + M(' : gare-le à quai toi-même ou paie des remorqueurs.'));
      }
    }
    requestAnimationFrame(frame);
  }

  // après un ordre pris au presse-papiers : si le haut du panneau est sorti de l'écran (téléphone), on l'y ramène
  function showPaperTop() {
    const el = $('paper'), tb = $('topbar');
    if (!el) return;
    const under = tb ? tb.getBoundingClientRect().bottom : 0;
    const r = el.getBoundingClientRect();
    if (r.top >= under - 1) return;                 // déjà visible : on ne touche pas au défilement
    window.scrollTo(0, Math.max(0, Math.round(window.scrollY + r.top - under - 6)));
  }

  // les grandes nouvelles : un navire acheté, un fret signé, avec la suite à faire
  let popupGo = null, signing = null;
  function showPopup(title, msg, sub, label, go) {
    $('bravo-title').textContent = title; $('bravo-msg').textContent = msg; $('bravo-sub').textContent = sub; $('bravo-go').textContent = label;
    popupGo = go; $('bravo').className = 'on';
  }
  function closePopup() { $('bravo').className = ''; const go = popupGo; popupGo = null; if (go) go(); }
  function goPanel(p) { panel = p; paperSig = ''; setView('port'); render(); showPaperTop(); }
  function showBravo(o) {
    const m = me();
    $('bravo-cv').hidden = false;
    PE.Ship.portrait($('bravo-cv'), o.id, m ? m.color : '#d2422c', o.cond);
    showPopup(M('FÉLICITATIONS, CAPITAINE !'), M('Le ') + o.name + ' (' + o.model.toLowerCase() + M(') est à toi, à quai à ') + portName(o.port) + '.', M('Bon vent, bonne mer et bonne chance !'), M('MONTER À BORD'), function () {
      const mm = me(), k = mm ? mm.ships.findIndex(function (s) { return s.uid === o.uid; }) : -1;
      if (k >= 0 && k !== mm.active) act('selectship', { i: k });
      goPanel('freight'); window.scrollTo(0, 0);
    });
  }
  // la réponse et la nouvelle vue n'arrivent pas dans un ordre sûr : on attend de voir le fret signé
  function checkSigned() {
    const m = signing && me(); if (!m || !m.ship) return;
    if (signing.total != null ? !(m.contract && m.contract.total === signing.total) : !m.ship.time) return;
    signing = null;
    const n = departSteps(m); if (!n) return;
    $('bravo-cv').hidden = true;
    showPopup(m.contract ? M('CARGAISON CHOISIE !') : M('NAVIRE LOUÉ !'), m.contract ? n.what : m.ship.name + ' ' + n.what, '', M('J\'AI COMPRIS'), null);
    $('bravo-sub').innerHTML = n.html;
  }

  // sur téléphone, les ordres montent sous le bandeau et la fiche remplit l'écran
  function showOrders() {
    const el = document.querySelector('.clipboard');
    if (window.innerWidth >= 860 || !el || !el.offsetHeight) { showPaperTop(); return; }
    window.scrollTo(0, Math.max(0, Math.round(window.scrollY + el.getBoundingClientRect().top - $('topbar').getBoundingClientRect().height - 4)));
  }

  // ---------- démarrage
  function init() {
    I18N.page(document);
    document.querySelectorAll('.langsw').forEach(function (b) {
      b.textContent = I18N.lang === 'en' ? 'Français' : 'English';
      b.addEventListener('click', function () { ls('pe.lang', I18N.lang === 'en' ? 'fr' : 'en'); location.reload(); });
    });
    const homeSel = $('j-home');
    WORLD.PORTS.forEach(function (p) {
      const o = document.createElement('option');
      o.value = p.id; o.textContent = p.name;
      homeSel.appendChild(o);
    });
    window.addEventListener('resize', function () { if ($('fortune')) drawFortune(me()); });
    document.addEventListener('input', function (e) {
      if (e.target.id === 'cover') coverOn = e.target.checked;
    });
    // le levier : seule la poignée commande, en la tirant. Toucher le cadran ou faire défiler la page ne change rien.
    let pull = null;
    document.addEventListener('touchstart', function (e) { if (e.target.closest && e.target.closest('.grab')) e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerdown', function (e) { if (e.target.closest('.grab')) pull = { x: e.clientX, y: e.clientY, from: seaKn.kn, moved: false }; });
    document.addEventListener('pointermove', function (e) {
      if (!pull || (!pull.moved && Math.hypot(e.clientX - pull.x, e.clientY - pull.y) < 8)) return;
      pull.moved = true; aimKn(e);
    });
    document.addEventListener('pointerup', function () { const p = pull; pull = null; if (p && p.moved) giveKn(); });
    document.addEventListener('pointercancel', function () { if (pull) { const p = pull; pull = null; setKn(p.from); } });
    const arrows = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
    document.addEventListener('keydown', function (e) { if (e.target.id === 'kn' && arrows[e.key]) { e.preventDefault(); setKn(seaKn.kn + arrows[e.key]); } });
    document.addEventListener('keyup', function (e) { if (e.target.id === 'kn' && arrows[e.key]) giveKn(); });
    document.addEventListener('click', function (e) {
      if (e.target.closest('#kn') && !e.target.closest('.grab')) { toast(M('Tire la poignée pour changer de vitesse.')); return; }
      const fs = e.target.closest('[data-focus]');
      if (fs) {   // toucher un navire sous la carte le choisit aussi : un seul navire « en cours » partout
        mapFocus = fs.getAttribute('data-focus'); lastC = 0; renderMapInfo(me()); centerMap();
        const k = me().ships.findIndex(function (s) { return s.uid === mapFocus; }); if (k >= 0 && k !== me().active) act('selectship', { i: k });
        return; }
      if (e.target.closest('[data-copycode]')) { copyCode(); return; }
      if (e.target.closest('[data-sharecode]')) { shareCode(); return; }
      const rs = e.target.closest('[data-resume]');
      if (rs) { resume($(rs.getAttribute('data-resume')).value, rs.getAttribute('data-resume') === 'j-code' ? 'j-msg' : null); return; }
      const pb = e.target.closest('[data-panel]');
      if (pb) {
        $('bravo').className = '';   // un bouton de la fenêtre « fret signé » mène à la fiche
        panel = pb.getAttribute('data-panel'); paperSig = ''; sellAsk = null;
        render(); if (document.body.classList.contains('ashore')) window.scrollTo(0, 0); else showOrders(); return; }
      if (e.target.closest('[data-leave]')) { panel = aboard(me()); paperSig = ''; render(); window.scrollTo(0, 0); return; }
      const td = e.target.closest('[data-todo]');
      if (td) {
        const i = Number(td.getAttribute('data-i'));
        panel = td.getAttribute('data-todo'); paperSig = '';
        if (i >= 0 && me() && me().active !== i) act('selectship', { i: i });
        render(); window.scrollTo(0, 0); return;
      }
      if (e.target.closest('[data-notif]')) { toggleNotif(); return; }
      const lg = e.target.closest('[data-lang]');
      if (lg) { ls('pe.lang', lg.getAttribute('data-lang')); location.reload(); return; }
      const dy = e.target.closest('[data-daily]');
      const rn = e.target.closest('[data-rename]');
      if (rn) { const s = me().ships.find(function (x) { return x.uid === rn.getAttribute('data-rename'); }), n = s && window.prompt(M('Nouveau nom du navire'), s.name); if (n) act('rename', { uid: s.uid, name: n }); return; }
      const wk = e.target.closest('[data-wreck]');
      if (wk) { openWreck((me().wrecks || []).find(function (w) { return String(w.at) === wk.getAttribute('data-wreck'); })); return; }
      if (dy) { act('daily', { key: dy.getAttribute('data-daily'), choice: dy.getAttribute('data-choice') }); return; }
      const fb = e.target.closest('[data-floor]');
      const fo = e.target.closest('[data-fortune]');
      if (fo) { fortuneAll = fo.getAttribute('data-fortune') === 'all'; drawFortune(me()); return; }
      const sa = e.target.closest('[data-sellask]');
      if (sa) { sellAsk = sa.getAttribute('data-sellask') || null; paperSig = ''; render(); return; }
      if (fb) { sellAsk = null; brokerFloor = Number(fb.getAttribute('data-floor')) || 2; paperSig = ''; render(); return; }
      if (e.target.closest('[data-enter]')) { openPilot('in'); return; }
      if (e.target.closest('[data-rescue]')) { openRescue(); return; }
      if (e.target.closest('[data-ice]')) { openField('ice'); return; }
      if (e.target.closest('[data-shoal]')) { openField('shoal'); return; }
      const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
      const a = b.getAttribute('data-act');
      // la suite s'affiche en haut de la fiche : on y remonte
      if (a === 'charter' || a === 'time') act(a, { offer: b.getAttribute('data-offer') }, function (o) { if (o.ok) { $('paper').scrollTop = 0; showPaperTop(); signing = { total: a === 'charter' ? o.total : null }; checkSigned(); } });
      else if (a === 'sail') {
        // on sort d'abord du port à la barre (fenêtre bleue), puis on appareille
        const to = b.getAttribute('data-to'), mm = me();
        if (PE.Pilot && mm && mm.ship && !mm.ship.trip) { pendingSail = { to: to, uid: mm.ship.uid }; openPilot('out'); }
        else act('sail', { to: to });
      }
      else if (a === 'stay') { pendingSail = null; coverOn = false; paperSig = ''; render(); }
      else if (a === 'setsail') { const ps = pendingSail; if (ps) { ps.kn = Number(b.getAttribute('data-kn')); sendPendingSail(); paperSig = ''; } }
      else if (a === 'alea') act('alea', { choice: b.getAttribute('data-choice') }, function (o) { if (o.ok) toast(o.text + (o.notes.length ? ' (' + o.notes.join(', ') + ')' : '')); });
      else if (a === 'book') act('book', { offer: b.getAttribute('data-offer') });
      else if (a === 'smuggle') act('smuggle', { offer: b.getAttribute('data-offer') });
      else if (a === 'speed') act('speed', { knots: Number(b.getAttribute('data-kn')) });
      else if (a === 'advance') act('advance', {});
      else if (a === 'refuel') act('refuel', { qty: Number(b.getAttribute('data-qty')) || 0 });
      else if (a === 'buyship') act('buyship', { ship: b.getAttribute('data-ship') }, function (o) { if (o.ok) showBravo(o); });
      else if (a === 'repair') act('repair', { target: Number(b.getAttribute('data-target')) || 100 });
      else if (a === 'office') act('office', {});
      else if (a === 'loan' || a === 'repay') act(a, { amount: Number(b.getAttribute('data-amount')) || 0 });
      else if (a === 'bust') { if (bustAsk || !me().ships.length) { bustAsk = false; act('bust', {}); } else { bustAsk = true; paperSig = ''; render(); } }
      else if (a === 'homeport') act('homeport', { port: b.getAttribute('data-port') });
      else if (a === 'sellship') { sellAsk = null; act('sellship', { uid: b.getAttribute('data-uid') }); }
      else if (a === 'wages') act('wages', { uid: b.getAttribute('data-uid'), level: b.getAttribute('data-level') });
      else if (a === 'agent') act('agent', { uid: b.getAttribute('data-uid'), on: b.getAttribute('data-on') === '1' });
      else if (a === 'layup') act('layup', { on: b.getAttribute('data-on') === '1' });
      else if (a === 'selectship') act('selectship', { i: Number(b.getAttribute('data-i')) || 0 });
      else if (a === 'pilot') act('pilot', { ok: b.getAttribute('data-ok') === '1' });
      else if (a === 'icetug') act('ice', { tug: true });
      else if (a === 'shoaltug') act('shoal', { tug: true });
      else if (a === 'entertug') act('pilot', { ok: false, mode: 'in' });
      else if (a === 'emote') act('emote', { k: b.getAttribute('data-k') });
    });
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        const tab = b.getAttribute('data-tab'), m = me();
        if (tab === 'today' || tab === 'settings') panel = tab;
        else if (tab === 'cabin' && (panel === 'today' || panel === 'settings' || panel === 'ship' || panel === 'office' || (panel === 'crew' && m && m.trip))) panel = m && m.ship ? aboard(m) : 'freight';
        paperSig = ''; setView(b.getAttribute('data-view')); render(); window.scrollTo(0, 0);
      });
    });
    function sendSay() { const v = $('say').value.trim(); if (!v) return; $('say').value = ''; act('say', { text: v }); }
    $('send').addEventListener('click', sendSay);
    $('say').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendSay(); });
    $('j-go').addEventListener('click', function () {
      const name = $('j-name').value.trim(), room = ($('j-salon').value.trim() || 'principal'), pace = $('j-pace').value;
      if (!name) { $('j-msg').textContent = M('Choisis un nom de capitaine.'); return; }
      $('j-msg').textContent = M('Connexion…');
      doJoin(name, room, pace);
    });
    $('j-name').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('j-go').click(); });

    token = ls('pe.token') || null;
    myName = ls('pe.name') || '';
    salon = ls('pe.salon') || 'principal';
    const pace = ls('pe.pace') || 'reel';
    $('j-company').value = ls('pe.company') || '';
    $('j-home').value = ls('pe.home') || 'hambourg';
    if ($('j-diff')) $('j-diff').value = ls('pe.diff') || 'expert';
    if (token && myName) {
      $('j-name').value = myName; $('j-salon').value = salon; $('j-pace').value = pace;
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      restoreView();
      // serveur qui redémarre ou réseau coupé : on garde la partie à l'écran et on réessaie, sans jamais proposer de refaire une compagnie
      const enter = function () {
        doJoin(myName, salon, pace, function (ok) {
          if (ok === null) { toast(M('Serveur injoignable.')); setTimeout(enter, 3000); }
          else if (!ok) { token = null; showJoin(); $('j-msg').textContent = M('Session expirée : reprends ton nom.'); }
        });
      };
      enter();
    } else showJoin();   // le formulaire ne s'affiche qu'à qui n'a pas de compagnie
    window.addEventListener('pagehide', keepView);
    document.addEventListener('visibilitychange', function () { if (document.hidden) keepView(); });
    // classement final : continuer la partie
    $('bravo-go').addEventListener('click', closePopup);
    $('fleet').addEventListener('change', function (e) { const i = Number(e.target.value); e.target.blur(); act('selectship', { i: i }); });
    const fc = $('final-continue');
    if (fc) fc.addEventListener('click', function () { act('keepgoing', {}); });
    // pilotage : boutons maintenus + clavier
    const PK = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'fwd', ArrowDown: 'back', a: 'left', d: 'right', w: 'fwd', s: 'back', q: 'tl', e: 'tr' };
    function pkOf(e) {
      // propulseur transversal : Ctrl + flèches (comme le manuel) ou Q / E
      if (e.ctrlKey && e.key === 'ArrowLeft') return 'tl';
      if (e.ctrlKey && e.key === 'ArrowRight') return 'tr';
      return PK[e.key] || null;
    }
    document.addEventListener('keydown', function (e) { if (!pilotSt) return; const k = pkOf(e); if (k) { pilotInp[k] = true; e.preventDefault(); } });
    // manuel : « Steer by hand is chosen by keying 1, the tugs help is requested by CR »
    document.addEventListener('keydown', function (e) {
      if (!pilotSt) return;
      if (e.key === '1') { e.preventDefault(); toast(M('Pour piloter : flèches du clavier ou boutons.')); return; }
      if (e.key === 'Enter' && !pilotSt.over) {
        e.preventDefault();
        pilotSt.over = 'fail';
        pilotSt.msg = M('Appel aux remorqueurs : ils ') + (pilotSt.mode === 'out' ? M('sortent') : M('garent')) + M(' le navire (') + PE.Pilot.TUG_FEE + M(' pièces).');
      }
    });
    document.addEventListener('keyup', function (e) {
      if (!pilotSt) return;
      if (e.key === 'Control') { pilotInp.tl = false; pilotInp.tr = false; return; }
      const k = pkOf(e); if (k) pilotInp[k] = false;
    });
    function pkSet(e, on) { const b = e.target.closest ? e.target.closest('[data-pk]') : null; if (!b || !pilotInp) return; if (on && e.preventDefault) e.preventDefault(); pilotInp[b.getAttribute('data-pk')] = on; b.classList.toggle('down', on); }
    document.addEventListener('pointerdown', function (e) { pkSet(e, true); });
    document.addEventListener('pointerup', function (e) { pkSet(e, false); });
    document.addEventListener('pointercancel', function (e) { pkSet(e, false); });
    const tug = $('pilot-tug'); if (tug) tug.addEventListener('click', function () { if (pilotSt && !pilotSt.over) { pilotSt.over = 'fail'; pilotSt.msg = pilotSt.mode === 'out' ? M('Appel aux remorqueurs : ils sortent le navire (300 pièces).') : M('Appel aux remorqueurs : ils garent le navire à quai (300 pièces).'); } });
    const qp = $('pilot-quit'); if (qp) qp.addEventListener('click', function () {
      const mm = me();
      if (pilotSt && pilotSt.mode === 'in' && mm && mm.trip && mm.trip.enter) {
        if (!pilotSt.over) { pilotSt.over = 'fail'; pilotSt.msg = M('Manœuvre abandonnée : les remorqueurs garent le navire à quai (') + PE.Pilot.TUG_FEE + M(' pièces).'); }
        return;
      }
      pendingSail = null; closePilot();
    });
    // sauvetage : boutons maintenus + clavier (mêmes touches que la manœuvre de port)
    const RK = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'fwd', ArrowDown: 'back', a: 'left', d: 'right', w: 'fwd', s: 'back' };
    document.addEventListener('keydown', function (e) { if (!rescueSt) return; const k = RK[e.key]; if (k) { rescueInp[k] = true; e.preventDefault(); } });
    document.addEventListener('keyup', function (e) { if (!rescueSt) return; const k = RK[e.key]; if (k) rescueInp[k] = false; });
    function rkSet(e, on) { const b = e.target.closest ? e.target.closest('[data-rk]') : null; if (!b || !rescueInp) return; if (on && e.preventDefault) e.preventDefault(); rescueInp[b.getAttribute('data-rk')] = on; b.classList.toggle('down', on); }
    document.addEventListener('pointerdown', function (e) { rkSet(e, true); });
    document.addEventListener('pointerup', function (e) { rkSet(e, false); });
    document.addEventListener('pointercancel', function (e) { rkSet(e, false); });
    $('wreck-quit').addEventListener('click', closeWreck);
    $('wreck-again').addEventListener('click', function () { wreckT0 = Date.now(); });
    const rq = $('rescue-quit'); if (rq) rq.addEventListener('click', function () { closeRescue(); });
    // champs de mer : boutons maintenus + clavier (mêmes touches que les autres manœuvres)
    const FK = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'fwd', ArrowDown: 'back', a: 'left', d: 'right', w: 'fwd', s: 'back' };
    Object.keys(FIELDS).forEach(function (kind) {
      const F = FIELDS[kind];
      document.addEventListener('keydown', function (e) { if (!F.st) return; const k = FK[e.key]; if (k) { F.inp[k] = true; e.preventDefault(); } });
      document.addEventListener('keyup', function (e) { if (!F.st) return; const k = FK[e.key]; if (k) F.inp[k] = false; });
      function fkSet(e, on) { const b = e.target.closest ? e.target.closest('[data-' + F.key + ']') : null; if (!b || !F.inp) return; if (on && e.preventDefault) e.preventDefault(); F.inp[b.getAttribute('data-' + F.key)] = on; b.classList.toggle('down', on); }
      document.addEventListener('pointerdown', function (e) { fkSet(e, true); });
      document.addEventListener('pointerup', function (e) { fkSet(e, false); });
      document.addEventListener('pointercancel', function (e) { fkSet(e, false); });
      const tug = $(kind + '-tug'); if (tug) tug.addEventListener('click', function () {
        if (!F.st || F.st.over) return;
        F.done = true;
        act(kind, { tug: true }, function (out) { if (out.ok) closeField(kind); else { F.done = false; $(kind + '-msg').textContent = out.error || M('Pas assez d\'argent pour les remorqueurs.'); } });
      });
      const quit = $(kind + '-quit'); if (quit) quit.addEventListener('click', function () { closeField(kind); });
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
    requestAnimationFrame(frame);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
