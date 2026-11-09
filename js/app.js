/* App controller: shared filter state, sidebar, view tabs, URL hash. */
(function () {
  const U = PX.util;
  const state = { view: 'map', project: '', area: '', year: '', type: '', showPlanned: false, includeVisits: true, sort: 'new' };
  let D = null;           // loaded data
  let lastFit = '';

  const $ = id => document.getElementById(id);

  // ---------- Filtering ----------
  function filterStructures(ignoreYear) {
    return D.structures.filter(s =>
      (!state.project || s.project === state.project) &&
      (!state.area || s.area === state.area) &&
      (ignoreYear || !state.year || s.year === state.year) &&
      (!state.type || s.type === state.type));
  }

  function filterPhotos(structs) {
    const set = new Set(structs);
    let list = D.photos.filter(p => set.has(p.s) && (state.includeVisits || p.kind === 'As-built'));
    const byDate = (a, b) => (a.date || 0) - (b.date || 0);
    if (state.sort === 'new') list.sort((a, b) => byDate(b, a));
    else if (state.sort === 'old') list.sort(byDate);
    else list.sort((a, b) => (a.s.area || '').localeCompare(b.s.area || '') || byDate(a, b));
    return list;
  }

  function selectionLabel() {
    const bits = [];
    if (state.area) bits.push(state.area + (state.project ? ' (' + state.project + ')' : ''));
    else if (state.project) bits.push(state.project);
    else bits.push('All projects');
    if (state.type) bits.push(state.type);
    if (state.year) bits.push(state.year);
    return bits.join(' · ');
  }

  // ---------- Filter controls ----------
  function opt(v, label, sel) { return '<option value="' + U.esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + U.esc(label) + '</option>'; }

  function fillSelects() {
    const projects = [...new Set(D.structures.map(s => s.project).filter(Boolean))].sort();
    $('f-project').innerHTML = opt('', 'All projects', state.project) + projects.map(p => opt(p, p, state.project)).join('');

    const areas = [...new Set(D.structures.filter(s => !state.project || s.project === state.project).map(s => s.area))].sort();
    $('f-area').innerHTML = opt('', state.project ? 'All areas in project' : 'All project areas', state.area) + areas.map(a => opt(a, a, state.area)).join('');

    const years = [...new Set(D.structures.map(s => s.year).filter(Boolean))].sort().reverse();
    $('f-year').innerHTML = opt('', 'All years', state.year) + years.map(y => opt(y, y, state.year)).join('');

    const types = [...U.countBy(D.structures, s => s.type)].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    $('f-type').innerHTML = opt('', 'All structure types', state.type) + types.map(t => opt(t, t, state.type)).join('');
  }

  // ---------- Sidebar ----------
  function renderSidebar() {
    const q = ($('area-search').value || '').trim().toLowerCase();
    const structs = filterStructures(false);
    const byArea = new Map();
    structs.forEach(s => { if (!byArea.has(s.area)) byArea.set(s.area, []); byArea.get(s.area).push(s); });

    // Group area polygons + structure-only areas by project
    const groups = new Map();
    const add = (proj, area, list, planned) => {
      const k = proj || 'Other';
      if (!groups.has(k)) groups.set(k, new Map());
      if (!groups.get(k).has(area)) groups.get(k).set(area, { list, planned });
    };
    D.areas.forEach(f => {
      const p = f.properties;
      if (state.project && p.Project_Name !== state.project) return;
      const list = byArea.get(p.Area_Name) || [];
      if (!list.length && !state.showPlanned) return;
      if (!list.length && (state.year || state.type)) return;
      add(p.Project_Name, p.Area_Name, list, !list.length);
    });
    byArea.forEach((list, area) => add(list[0].project, area, list, false));   // areas without a polygon

    const html = [...groups.keys()].sort().map(proj => {
      const areas = [...groups.get(proj)].filter(([a]) => !q || a.toLowerCase().includes(q) || proj.toLowerCase().includes(q));
      if (!areas.length) return '';
      areas.sort((a, b) => b[1].list.length - a[1].list.length || a[0].localeCompare(b[0]));
      const total = areas.reduce((n, [, v]) => n + v.list.length, 0);
      return '<div class="proj-group"><button class="proj-head' + (state.project === proj ? ' active' : '') + '" data-project="' + U.esc(proj) + '"><span>' + U.esc(proj) + '</span><small>' + total + '</small></button>' +
        areas.map(([a, v]) => {
          const photos = v.list.reduce((n, s) => n + s.photos.length, 0);
          const yrs = U.yearRange(new Set(v.list.map(s => s.year)));
          return '<button class="area-card' + (state.area === a ? ' active' : '') + (v.planned ? ' planned' : '') + '" data-project="' + U.esc(proj) + '" data-area="' + U.esc(a) + '">' +
            '<span class="area-name">' + U.esc(a) + '</span>' +
            (v.planned ? '<span class="area-sub">Planned · no structures mapped yet</span>'
              : '<span class="area-sub">' + v.list.length + ' structures · ' + photos + ' photos' + (yrs ? ' · ' + yrs : '') + '</span>') + '</button>';
        }).join('') + '</div>';
    }).join('');
    $('area-list').innerHTML = html || '<p class="muted pad">No project areas match.</p>';
    renderSummary(structs);
  }

  function renderSummary(structs) {
    const box = $('area-summary');
    if (!state.area && !state.project) { box.hidden = true; return; }
    box.hidden = false;
    const photos = filterPhotos(structs);
    const poly = D.areas.find(f => f.properties.Area_Name === state.area);
    const first = poly && poly.properties.Date_of_Construction;
    const types = [...U.countBy(structs, s => s.type)].sort((a, b) => b[1] - a[1]);
    const max = types.length ? types[0][1] : 1;
    box.innerHTML =
      '<div class="sum-head"><div><small>' + U.esc(state.area ? (state.project || '') : 'Project') + '</small><h2>' + U.esc(state.area || state.project) + '</h2></div>' +
      '<button class="icon-btn" id="sum-clear" title="Clear selection" aria-label="Clear selection">✕</button></div>' +
      '<div class="sum-kpis"><div><b>' + structs.length + '</b><span>structures</span></div>' +
      '<div><b>' + U.yearRange(new Set(structs.map(s => s.year))) + '</b><span>built</span></div>' +
      '<div><b>' + photos.length + '</b><span>photos</span></div></div>' +
      (first ? '<p class="muted small">First treatment: ' + U.fmtDate(first) + '</p>' : '') +
      '<div class="type-bars">' + types.slice(0, 6).map(([t, n]) =>
        '<div class="tb"><span>' + U.esc(t) + '</span><div><i style="width:' + Math.max(4, 100 * n / max) + '%;background:' + PX.map.colorFor(t) + '"></i></div><b>' + n + '</b></div>').join('') + '</div>' +
      (photos.length ? '<div class="strip">' + photos.slice(0, 8).map((p, i) => '<img loading="lazy" src="' + p.url + '" data-i="' + i + '" alt="">').join('') + '</div>' : '') +
      '<div class="sum-actions"><button class="btn btn-primary btn-sm" data-goto="photos">All photos</button><button class="btn btn-sm" data-goto="stats">Build stats</button></div>';
    $('sum-clear').onclick = () => setState({ project: '', area: '' }, { fit: 'home' });
    box.querySelectorAll('.strip img').forEach((img, i) => {
      PX.photos.attachDrag(img, photos[i]);
      img.onclick = () => PX.photos.openLightbox(photos, i);
    });
    box.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => setState({ view: b.dataset.goto }));
  }

  // ---------- Views ----------
  function showView() {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === state.view));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + state.view));
    document.body.dataset.view = state.view;
    if (state.view === 'map') PX.map.invalidate();
  }

  function render(opts) {
    opts = opts || {};
    fillSelects();
    showView();
    const structs = filterStructures(false);
    $('f-summary').textContent = structs.length.toLocaleString() + ' structures';

    PX.map.setStructures(structs);
    PX.map.highlight(state.project, state.area);
    renderSidebar();

    if (state.view === 'photos') PX.photos.renderGrid(filterPhotos(structs), selectionLabel());
    if (state.view === 'stats') PX.stats.render(filterStructures(true), structs, filterPhotos(structs), selectionLabel());

    // Zoom to selection when it changes
    const key = state.project + '|' + state.area;
    if (opts.fit === 'home') { PX.map.home(); lastFit = key; }
    else if (key !== lastFit && (state.area || state.project)) {
      const polys = D.areas.filter(f => state.area ? f.properties.Area_Name === state.area : f.properties.Project_Name === state.project);
      const pts = PX.map.boundsOfAreas(polys).concat(structs.map(s => [s.lat, s.lng]));
      PX.map.fitTo(pts, state.area ? 17 : 14);
      lastFit = key;
    }
    writeHash();
  }

  function setState(patch, opts) {
    if ('project' in patch && !('area' in patch) && patch.project !== state.project) patch.area = '';
    Object.assign(state, patch);
    // keep project consistent with area
    if (state.area && !state.project) {
      const s = D.structures.find(x => x.area === state.area);
      const f = D.areas.find(x => x.properties.Area_Name === state.area);
      state.project = (s && s.project) || (f && f.properties.Project_Name) || '';
    }
    render(opts);
  }

  // ---------- URL hash (shareable links) ----------
  const HASH_KEYS = ['view', 'project', 'area', 'year', 'type'];
  function writeHash() {
    const p = new URLSearchParams();
    HASH_KEYS.forEach(k => { if (state[k] && !(k === 'view' && state[k] === 'map')) p.set(k, state[k]); });
    const h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    HASH_KEYS.forEach(k => { if (p.get(k)) state[k] = p.get(k); });
  }

  // ---------- Wiring ----------
  function wire() {
    document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => setState({ view: b.dataset.view }));
    $('f-project').onchange = e => setState({ project: e.target.value });
    $('f-area').onchange = e => setState({ area: e.target.value });
    $('f-year').onchange = e => setState({ year: e.target.value });
    $('f-type').onchange = e => setState({ type: e.target.value });
    $('f-reset').onclick = () => setState({ project: '', area: '', year: '', type: '' }, { fit: 'home' });
    $('area-search').oninput = renderSidebar;
    $('show-planned').onchange = e => setState({ showPlanned: e.target.checked });
    $('photo-visits').onchange = e => setState({ includeVisits: e.target.checked });
    $('photo-sort').onchange = e => setState({ sort: e.target.value });
    $('photo-zip').onclick = e => {
      const list = PX.photos.getGridList();
      const name = U.ymd(Date.now()) + '_CA_Inland_Trout_' + U.slug(state.area || state.project || 'All') + (state.year ? '_' + state.year : '') + '_photos.zip';
      PX.photos.downloadZip(list, name, $('photo-zip-note'), e.currentTarget);
    };
    $('area-list').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('area-card')) setState({ project: b.dataset.project, area: b.dataset.area });
      else if (b.classList.contains('proj-head')) setState({ project: state.project === b.dataset.project && !state.area ? '' : b.dataset.project, area: '' }, state.project === b.dataset.project && !state.area ? { fit: 'home' } : {});
      if (window.innerWidth < 800) document.body.classList.remove('sidebar-open');
    });
    $('stats-table').addEventListener('click', e => {
      const a = e.target.closest('a[data-area]');
      if (a) { e.preventDefault(); setState({ area: a.dataset.area, project: '' }); }
    });
    $('sidebar-toggle').onclick = () => document.body.classList.toggle('sidebar-open');
    $('about-btn').onclick = () => { $('about').hidden = false; };
    $('about-close').onclick = () => { $('about').hidden = true; };
    window.addEventListener('resize', () => { PX.stats.resize(); });
  }

  async function start() {
    PX.map.init({
      onAreaClick: (project, area) => { if (area !== state.area) setState({ project, area }); },
      onOpenStructurePhotos: oid => {
        const s = D.structures.find(x => x.oid === oid);
        if (s && s.photos.length) PX.photos.openLightbox(s.photos, 0);
      },
    });
    PX.photos.init();
    wire();
    readHash();
    try {
      D = await PX.data.load(msg => { $('loading-msg').textContent = msg; });
    } catch (e) {
      console.error(e);
      $('loading-msg').innerHTML = 'Could not load data from ArcGIS Online.<br><small>' + U.esc(e.message) + '</small>';
      return;
    }
    const built = new Set(D.structures.map(s => s.area));
    PX.map.setAreas(D.areas, built);
    $('data-stamp').textContent = 'Live from ArcGIS Online · loaded ' + D.loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('loading').hidden = true;
    lastFit = '';
    render();
  }

  window.addEventListener('DOMContentLoaded', start);
})();
