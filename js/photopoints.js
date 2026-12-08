/* Repeat photo points: sidebar "Photo points" tab, point detail, and a full-screen time-series viewer.
 * Layer 0 (Photo Points) gives the point and its first attached photo (card / baseline image).
 * Table 1 (Photos) holds one row per repeat visit (ParentID -> GlobalID) with the photos attached.
 * The viewer shows only the repeat photos from the table, never the parent point's photo.
 */
(function () {
  const C = PX.config;
  const U = PX.util;
  let points = [];
  const byOid = new Map();

  const P = () => C.photoPoints || {};
  const enabled = () => !!(C.photoPoints && C.photoPoints.url && C.photoPoints.photosUrl);
  const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
  const guid = g => (g || '').replace(/[{}]/g, '').toLowerCase();
  const natural = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { numeric: true, sensitivity: 'base' });
  const STATUS = { pre: 'Pre-treatment', post: 'Post-treatment' };
  const normStatus = v => { const s = String(v || '').trim().toLowerCase(); return s.startsWith('pre') ? 'pre' : s.startsWith('post') ? 'post' : null; };
  const DIR_DEG = { north: 0, east: 90, south: 180, west: 270 };
  const monthYear = ms => ms ? new Date(ms).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'America/Los_Angeles' }) : 'Date unknown';
  const yearOf = ms => ms ? new Date(ms).toLocaleDateString('en-US', { year: 'numeric', timeZone: 'America/Los_Angeles' }) : '';
  const dirDeg = pp => (pp.direction ? DIR_DEG[pp.direction.toLowerCase()] : null);
  // Shorten text at a word boundary for cards (full text goes in the title tooltip)
  const snip = (s, n) => {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    const cut = s.lastIndexOf(' ', n);
    return s.slice(0, cut > n * 0.6 ? cut : n).replace(/[\s,;:.\-–]+$/, '') + '…';
  };
  const DESC_CHARS = 90;

  // ---------- Data ----------
  async function load() {
    const cfg = P(), F = cfg.fields, G = cfg.photoFields;
    const [pf, tf] = await Promise.all([
      PX.data.fieldsFor(cfg.url, Object.values(F)),
      PX.data.fieldsFor(cfg.photosUrl, Object.values(G)),
    ]);
    const [pFeats, tFeats] = await Promise.all([
      PX.data.queryAll(cfg.url, { outFields: pf.join(','), returnGeometry: true }),
      PX.data.queryAll(cfg.photosUrl, { outFields: tf.join(','), returnGeometry: false }),
    ]);

    points = []; byOid.clear();
    let unassigned = 0;
    for (const f of pFeats) {
      const a = f.attributes;
      const lat = f.geometry ? f.geometry.y : a[F.lat], lng = f.geometry ? f.geometry.x : a[F.lng];
      if (lat == null || lng == null || isNaN(lat) || isNaN(lng)) continue;
      const dir = clean(a[F.direction]);
      const pp = {
        oid: a[F.oid], gid: guid(a[F.gid]),
        name: clean(a[F.name]), number: clean(a[F.number] != null ? String(a[F.number]) : null),
        desc: clean(a[F.description]), project: clean(a[F.project]), area: clean(a[F.area]), reach: clean(a[F.reach]),
        direction: dir && DIR_DEG[dir.toLowerCase()] != null ? dir : null,
        lat, lng, cover: null, repeats: [],
      };
      if (C.excludeProjects.includes(pp.project) || (cfg.excludeNames || []).includes(pp.name)) continue;
      if (!pp.area) { unassigned++; if (!cfg.showUnassigned) continue; pp.area = 'Unassigned'; }
      if (!pp.name) pp.name = pp.area + ' photo point' + (pp.number ? ' ' + pp.number : '');
      points.push(pp);
    }
    points.forEach(pp => byOid.set(pp.oid, pp));
    const byGid = new Map(points.map(pp => [pp.gid, pp]));

    const rows = [];
    tFeats.forEach(f => {
      const a = f.attributes;
      const pp = byGid.get(guid(a[G.parent]));
      if (pp) rows.push({ oid: a[G.oid], pp, date: a[G.date] || null, comments: clean(a[G.comments]), label: clean(a[G.name]), status: normStatus(a[G.status]) });
    });
    const rowByOid = new Map(rows.map(r => [r.oid, r]));

    const [pg, rg] = await Promise.all([
      PX.data.queryAttachments(cfg.url, points.map(pp => pp.oid)),
      PX.data.queryAttachments(cfg.photosUrl, rows.map(r => r.oid)),
    ]);
    pg.forEach(g => {
      const pp = byOid.get(g.parentObjectId);
      const img = pp && g.attachmentInfos.find(U.isImage);
      if (img) pp.cover = { url: img.url, size: img.size, origName: img.name };
    });
    rg.forEach(g => {
      const r = rowByOid.get(g.parentObjectId);
      if (!r) return;
      const pp = r.pp;
      g.attachmentInfos.filter(U.isImage).forEach(at => {
        pp.repeats.push({
          id: 'r' + at.id, url: at.url, size: at.size, origName: at.name, kind: 'Photo point',
          date: r.date, comments: r.comments, status: r.status, label: r.label, pp,
          fileName: U.ymd(r.date) + '_' + U.slug(pp.area) + '_Photo_Point_' + U.slug(pp.number || pp.name) + '_' + at.id + '.jpg',
        });
      });
    });
    points.forEach(pp => {
      pp.repeats.sort((a, b) => (a.date || Infinity) - (b.date || Infinity) || natural(a.id, b.id));
      pp.years = U.yearRange(new Set(pp.repeats.map(p => yearOf(p.date))));
      pp.pre = pp.repeats.filter(p => p.status === 'pre').length;
      pp.post = pp.repeats.filter(p => p.status === 'post').length;
    });
    points.sort((a, b) => natural(a.project, b.project) || natural(a.area, b.area) || natural(a.number, b.number) || natural(a.name, b.name));
    if (unassigned) console.info('[PX] ' + unassigned + ' photo points have no Area_Name (hidden; QAQC backlog).');
    return points;
  }

  const get = oid => byOid.get(+oid) || null;
  const all = () => points;

  function summarize(list) {
    const photos = list.reduce((n, pp) => n + pp.repeats.length, 0);
    const dates = list.flatMap(pp => pp.repeats.map(p => p.date)).filter(Boolean);
    return {
      points: list.length, photos,
      withRepeats: list.filter(pp => pp.repeats.length).length,
      years: U.yearRange(new Set(dates.map(yearOf))),
    };
  }

  // ---------- Sidebar: list ----------
  const thumbOf = pp => (pp.cover ? pp.cover.url : pp.repeats[0] ? pp.repeats[0].url : '');
  const dirLabel = pp => (pp.direction ? 'Facing ' + pp.direction : '');
  const statusTag = st => (st ? '<span class="pp-st st-' + st + '">' + (st === 'pre' ? 'Pre' : 'Post') + '</span>' : '');

  function listHtml(list, q, place) {
    const s = summarize(list);
    q = (q || '').trim().toLowerCase();
    const shown = q ? list.filter(pp => [pp.name, pp.area, pp.project, pp.number, pp.reach, pp.desc].some(v => v && String(v).toLowerCase().includes(q))) : list;
    const groups = new Map();
    shown.forEach(pp => { const k = pp.area; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(pp); });
    const body = [...groups].map(([area, pts]) =>
      '<div class="pp-group"><button type="button" class="pp-ghead" data-area="' + U.esc(area) + '" data-project="' + U.esc(pts[0].project || '') + '" title="Show only this project area">' +
      '<b>' + U.esc(area) + '</b><small>' + U.esc(pts[0].project || '') + ' · ' + pts.length + ' point' + (pts.length === 1 ? '' : 's') + '</small></button>' +
      '<div class="pp-cards">' + pts.map(cardHtml).join('') + '</div></div>').join('');
    return '<div class="pp-intro"><small>Repeat photography</small><h2>Photo points</h2>' +
      '<p>Crews return to the same spot, facing the same way, to re-photograph a meadow before and after treatment. Pick a point to zoom to it and step through its photos over time.</p>' +
      '<div class="pills"><span class="pill p-coral"><b>' + s.points + '</b> point' + (s.points === 1 ? '' : 's') + '</span>' +
      '<span class="pill p-gold"><b>' + s.photos.toLocaleString() + '</b> repeat photo' + (s.photos === 1 ? '' : 's') + '</span>' +
      (s.years ? '<span class="pill p-river">' + U.esc(s.years) + '</span>' : '') + '</div>' +
      (place ? '<p class="pp-scope">Showing: <b>' + U.esc(place) + '</b></p>' : '') + '</div>' +
      (body || '<p class="muted pad">' + (list.length ? 'No photo points match.' : 'No photo points for this selection yet.') + '</p>');
  }

  function cardHtml(pp) {
    const img = thumbOf(pp), n = pp.repeats.length;
    return '<button type="button" class="pp-card' + (n ? '' : ' solo') + '" data-pp="' + pp.oid + '">' +
      '<span class="pp-thumb">' + (img ? '<img loading="lazy" decoding="async" alt="" src="' + U.sized(img, 240) + '">' : '') +
      (n ? '<em title="Repeat photos">' + n + '</em>' : '') + '</span>' +
      '<span class="pp-cbody"><span class="pp-name">' + U.esc(pp.name) + '</span>' +
      (pp.desc ? '<span class="pp-cdesc" title="' + U.esc(pp.desc) + '">' + U.esc(snip(pp.desc, DESC_CHARS)) + '</span>' : '') +
      '<span class="pp-meta">' + [pp.number ? 'No. ' + U.esc(pp.number) : '', U.esc(dirLabel(pp))].filter(Boolean).join(' · ') + '</span>' +
      '<span class="pp-meta">' + (n ? n + ' photo' + (n === 1 ? '' : 's') + (pp.years ? ' · ' + U.esc(pp.years) : '') : 'Baseline photo only') + '</span>' +
      (pp.pre || pp.post ? '<span class="pp-tags">' + (pp.pre ? '<span class="pp-st st-pre">' + pp.pre + ' pre</span>' : '') + (pp.post ? '<span class="pp-st st-post">' + pp.post + ' post</span>' : '') + '</span>' : '') +
      '</span></button>';
  }

  // ---------- Sidebar: point detail ----------
  function detailHtml(pp, list) {
    const i = list.indexOf(pp);
    const prev = i >= 0 && list.length > 1 ? list[(i + list.length - 1) % list.length] : null;
    const next = i >= 0 && list.length > 1 ? list[(i + 1) % list.length] : null;
    const n = pp.repeats.length;
    const cover = pp.cover ? pp.cover.url : '';
    const nav = (q, cls, ch) => q ? '<button type="button" class="fr-nav ' + cls + '" data-pp="' + q.oid + '" title="' + U.esc(q.name) + '" aria-label="' + (cls === 'prev' ? 'Previous' : 'Next') + ' photo point: ' + U.esc(q.name) + '">' + ch + '</button>' : '';
    return '<div class="pp-hero' + (cover ? '' : ' no-img') + '">' +
      (cover ? '<img src="' + U.sized(cover, 900) + '" alt="Photo point ' + U.esc(pp.name) + '">' : '') +
      nav(prev, 'prev', '‹') + nav(next, 'next', '›') +
      '<button type="button" class="icon-btn fr-close pp-close" aria-label="Back to all photo points" title="All photo points">✕</button>' +
      (i >= 0 ? '<span class="fr-count">' + (i + 1) + ' of ' + list.length + '</span>' : '') + '</div>' +
      '<div class="fr-head"><small>' + U.esc(pp.area) + (pp.project ? ' · ' + U.esc(pp.project) : '') + '</small><h2>' + U.esc(pp.name) + '</h2></div>' +
      '<div class="pills">' +
      (pp.number ? '<span class="pill p-soft">No. ' + U.esc(pp.number) + '</span>' : '') +
      (pp.direction ? '<span class="pill p-dir"><i style="transform:rotate(' + dirDeg(pp) + 'deg)">▲</i>Facing ' + U.esc(pp.direction) + '</span>' : '') +
      (pp.reach ? '<span class="pill p-soft">' + U.esc(pp.reach) + '</span>' : '') + '</div>' +
      (pp.desc ? '<p class="pp-desc">' + U.esc(pp.desc) + '</p>' : '') +
      '<div class="sum-box b-pp"><div class="sb-head"><h3>Photo time series</h3><small>' +
      (n ? 'Repeat photos from this point, oldest first' : 'No repeat photos yet: the photo above is the only one') + '</small></div>' +
      (n ? '<div class="pills"><span class="pill p-gold"><b>' + n + '</b> photo' + (n === 1 ? '' : 's') + '</span>' +
        (pp.years ? '<span class="pill p-river">' + U.esc(pp.years) + '</span>' : '') +
        (pp.pre ? '<span class="pill p-pre"><b>' + pp.pre + '</b> pre-treatment</span>' : '') +
        (pp.post ? '<span class="pill p-post"><b>' + pp.post + '</b> post-treatment</span>' : '') + '</div>' +
        '<div class="pp-strip">' + pp.repeats.map((p, k) =>
          '<button type="button" class="pp-sthumb" data-i="' + k + '" title="' + U.esc(U.fmtDate(p.date) + (p.status ? ' · ' + STATUS[p.status] : '')) + '">' +
          '<img loading="lazy" src="' + U.sized(p.url, 240) + '" alt=""><span>' + U.esc(monthYear(p.date)) + '</span>' + statusTag(p.status) + '</button>').join('') + '</div>' +
        '<div class="pp-actions"><button type="button" class="btn btn-primary btn-sm pp-open" data-i="0">▶ Browse the time series</button>' +
        (n >= 2 ? '<button type="button" class="btn btn-sm pp-compare">Compare before / after</button>' : '') + '</div>'
        : '') +
      '</div>' +
      '<button type="button" class="sb-link pp-zoom">Zoom to this point on the map →</button>';
  }

  // ---------- Full-screen time-series viewer ----------
  const V = { pp: null, i: 0, mode: 'series', a: 0, b: 0, pos: 50 };
  const $ = id => document.getElementById(id);

  // Default comparison: last pre-treatment photo vs the latest photo (else first vs latest)
  function defaultPair(list) {
    const last = list.length - 1;
    let a = -1;
    list.forEach((p, k) => { if (p.status === 'pre') a = k; });
    if (a < 0 || a === last) a = 0;
    return [a, last];
  }

  function open(pp, idx, mode) {
    if (!pp || !pp.repeats.length) return;
    V.pp = pp; V.i = Math.max(0, Math.min(idx || 0, pp.repeats.length - 1));
    V.mode = mode === 'compare' && pp.repeats.length > 1 ? 'compare' : 'series';
    [V.a, V.b] = defaultPair(pp.repeats); V.pos = 50;
    $('ppv').hidden = false;
    document.body.classList.add('no-scroll');
    draw();
  }

  function close() { $('ppv').hidden = true; document.body.classList.remove('no-scroll'); V.pp = null; }

  const optList = (list, sel) => list.map((p, k) => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' +
    U.esc(U.fmtDate(p.date) + (p.status ? ' · ' + (p.status === 'pre' ? 'Pre' : 'Post') : '')) + '</option>').join('');

  function draw() {
    const pp = V.pp, list = pp.repeats, compare = V.mode === 'compare';
    $('ppv-kicker').textContent = pp.area + (pp.project ? ' · ' + pp.project : '');
    $('ppv-name').textContent = pp.name;
    $('ppv-sub').textContent = [list.length + ' repeat photo' + (list.length === 1 ? '' : 's'), pp.years, dirLabel(pp)].filter(Boolean).join(' · ');
    document.querySelectorAll('#ppv-mode button').forEach(b => b.classList.toggle('active', b.dataset.mode === V.mode));
    $('ppv-mode').hidden = list.length < 2;
    $('ppv').classList.toggle('is-compare', compare);

    const stage = $('ppv-stage');
    if (compare) {
      const A = list[V.a], B = list[V.b];
      stage.innerHTML =
        '<div class="cmp" style="--pos:' + V.pos + '%">' +
        '<img class="cmp-a" src="' + U.sized(A.url, 1800) + '" alt="' + U.esc(pp.name + ', ' + U.fmtDate(A.date)) + '">' +
        '<img class="cmp-b" src="' + U.sized(B.url, 1800) + '" alt="' + U.esc(pp.name + ', ' + U.fmtDate(B.date)) + '">' +
        '<span class="cmp-line"><i>⟷</i></span>' +
        '<span class="cmp-lbl l">' + U.esc(U.fmtDate(A.date)) + statusTag(A.status) + '</span>' +
        '<span class="cmp-lbl r">' + U.esc(U.fmtDate(B.date)) + statusTag(B.status) + '</span>' +
        '<input class="cmp-range" type="range" min="0" max="100" value="' + V.pos + '" aria-label="Drag to compare the two photos"></div>';
      const box = stage.querySelector('.cmp');
      stage.querySelector('.cmp-range').oninput = e => { V.pos = +e.target.value; box.style.setProperty('--pos', V.pos + '%'); };
      $('ppv-info').innerHTML =
        '<div class="ppv-pick"><label><span>Left</span><select data-side="a">' + optList(list, V.a) + '</select></label>' +
        '<label><span>Right</span><select data-side="b">' + optList(list, V.b) + '</select></label></div>' +
        '<p class="ppv-hint">Drag across the photo to wipe between dates. Thumbnails below change the right-hand photo.</p>';
      $('ppv-info').querySelectorAll('select').forEach(s => s.onchange = () => { V[s.dataset.side] = +s.value; draw(); });
    } else {
      const p = list[V.i];
      stage.innerHTML =
        '<button type="button" class="lb-nav prev" data-step="-1" aria-label="Earlier photo"' + (list.length < 2 ? ' hidden' : '') + '>‹</button>' +
        '<img class="ppv-img loading" src="' + U.sized(p.url, 1800) + '" alt="' + U.esc(pp.name + ', ' + U.fmtDate(p.date)) + '">' +
        '<button type="button" class="lb-nav next" data-step="1" aria-label="Later photo"' + (list.length < 2 ? ' hidden' : '') + '>›</button>';
      const img = stage.querySelector('.ppv-img');
      img.onload = () => img.classList.remove('loading');
      PX.photos.attachDrag(img, p);
      $('ppv-info').innerHTML =
        '<div class="ppv-meta"><div class="ppv-when">' + U.esc(U.fmtDate(p.date)) + statusTag(p.status) + '</div>' +
        '<div class="ppv-of">Photo ' + (V.i + 1) + ' of ' + list.length + (p.status ? ' · ' + STATUS[p.status] : '') + '</div>' +
        (p.comments ? '<p class="ppv-note" title="' + U.esc(p.comments) + '">' + U.esc(p.comments) + '</p>' : '') + '</div>' +
        '<div class="ppv-actions"><button type="button" class="btn btn-primary btn-sm" id="ppv-dl">Download original</button>' +
        '<a class="btn btn-sm" target="_blank" rel="noopener" href="' + U.esc(p.url) + '">Open full size</a></div>';
      $('ppv-dl').onclick = e => PX.photos.downloadOne(p, e.currentTarget);
      [V.i - 1, V.i + 1].forEach(k => { if (list[k]) { const im = new Image(); im.src = U.sized(list[k].url, 1800); } });
    }

    // Timeline: thumbnails oldest -> newest, a year marker at each new year, and a scrubber
    const cur = compare ? V.b : V.i;
    let lastYear = null;
    $('ppv-strip').innerHTML = list.map((p, k) => {
      const y = yearOf(p.date), mark = y !== lastYear ? '<b class="ppv-year">' + (y || '?') + '</b>' : '';
      lastYear = y;
      const tag = compare ? (k === V.a ? '<em class="ab">L</em>' : k === V.b ? '<em class="ab">R</em>' : '') : '';
      return mark + '<button type="button" class="ppv-thumb' + (k === cur ? ' active' : '') + (compare && k === V.a ? ' is-a' : '') + '" data-i="' + k + '" title="' + U.esc(U.fmtDate(p.date)) + '">' +
        '<img loading="lazy" src="' + U.sized(p.url, 240) + '" alt=""><span>' + U.esc(monthYear(p.date)) + '</span>' + statusTag(p.status) + tag + '</button>';
    }).join('');
    const sc = $('ppv-scrub');
    sc.max = list.length - 1; sc.value = cur; sc.hidden = list.length < 2;
    const act = $('ppv-strip').querySelector('.ppv-thumb.active');
    if (act) act.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function step(d) {
    if (!V.pp) return;
    const n = V.pp.repeats.length;
    if (V.mode === 'compare') V.b = (V.b + d + n) % n; else V.i = (V.i + d + n) % n;
    draw();
  }

  function initViewer() {
    $('ppv-close').onclick = close;
    $('ppv').addEventListener('click', e => { if (e.target.id === 'ppv') close(); });
    $('ppv-mode').addEventListener('click', e => {
      const b = e.target.closest('button[data-mode]');
      if (!b || !V.pp) return;
      if (b.dataset.mode === 'series' && V.mode === 'compare') V.i = V.b;
      V.mode = b.dataset.mode; draw();
    });
    $('ppv-stage').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) step(+b.dataset.step); });
    $('ppv-strip').addEventListener('click', e => {
      const b = e.target.closest('.ppv-thumb'); if (!b || !V.pp) return;
      if (V.mode === 'compare') V.b = +b.dataset.i; else V.i = +b.dataset.i;
      draw();
    });
    $('ppv-scrub').oninput = e => { if (!V.pp) return; if (V.mode === 'compare') V.b = +e.target.value; else V.i = +e.target.value; draw(); };
    document.addEventListener('keydown', e => {
      if ($('ppv').hidden || /SELECT|INPUT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    });
    let x0 = null;
    const stage = $('ppv-stage');
    stage.addEventListener('touchstart', e => { x0 = V.mode === 'series' ? e.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); x0 = null; });
  }

  // handlers: { onSelect(oid | ''), onArea(project, area), onZoom(oid), current() }
  function wire(listEl, detailEl, h) {
    initViewer();
    listEl.addEventListener('click', e => {
      const c = e.target.closest('[data-pp]'); if (c) { h.onSelect(c.dataset.pp); return; }
      const g = e.target.closest('.pp-ghead'); if (g) h.onArea(g.dataset.project, g.dataset.area);
    });
    detailEl.addEventListener('click', e => {
      const t = e.target;
      const nav = t.closest('[data-pp]'); if (nav) { h.onSelect(nav.dataset.pp); return; }
      if (t.closest('.pp-close')) { h.onSelect(''); return; }
      const pp = h.current(); if (!pp) return;
      const th = t.closest('.pp-sthumb, .pp-open'); if (th) { open(pp, +th.dataset.i || 0, 'series'); return; }
      if (t.closest('.pp-compare')) { open(pp, 0, 'compare'); return; }
      if (t.closest('.pp-zoom')) h.onZoom(pp.oid);
    });
  }

  PX.photoPoints = { enabled, load, get, all, summarize, listHtml, detailHtml, open, close, wire, thumbOf, dirDeg };
})();
