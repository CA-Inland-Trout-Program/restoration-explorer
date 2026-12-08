/* App controller: shared filter state, sidebar, view tabs, URL hash. */
(function () {
  const U = PX.util;
  const state = { view: 'map', project: '', area: '', year: '', type: '', show: '', includeVisits: true, sort: 'new', side: 'areas', fish: '', pp: '', ppMap: false };  // show: '' = as-built stats, 'needs' = structure designs; side: sidebar tab ('areas' | 'fish' | 'pp'); fish: species id (js/species_data.js); pp: photo point OBJECTID; ppMap: photo points shown on the map
  let D = null;           // loaded data
  let lastFit = '', lastFishFit = '', lastPPFit = '';
  let ppError = false, ppTouched = false;   // ppTouched: the visitor has turned the photo point layer on/off themselves

  const $ = id => document.getElementById(id);

  // ---------- Filtering ----------
  function filterStructures(ignoreYear) {
    return D.structures.filter(s =>
      (!state.project || s.project === state.project) &&
      (!state.area || s.area === state.area) &&
      (ignoreYear || !state.year || s.year === state.year) &&
      (!state.type || s.type === state.type));
  }

  // Design specs follow project / area only (spec structure types and build years differ from as-builts)
  function filterSpecs() {
    return (D.specs || []).filter(sp =>
      (!state.project || sp.project === state.project) &&
      (!state.area || sp.area === state.area));
  }

  // Treatment lines follow project / area / year (they have no structure type)
  function filterTreatments(ignoreYear) {
    return (D.treatments || []).filter(r =>
      (!state.project || r.project === state.project) &&
      (!state.area || r.area === state.area) &&
      (ignoreYear || !state.year || r.year === state.year));
  }

  // Repeat photo points follow project / area only
  function filterPhotoPoints() {
    return (D.photoPoints || []).filter(pp =>
      (!state.project || pp.project === state.project) &&
      (!state.area || pp.area === state.area));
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

  function placeLabel() {
    if (state.area) return state.area + (state.project ? ' (' + state.project + ')' : '');
    return state.project || 'All projects';
  }

  // ---------- Filter controls ----------
  function opt(v, label, sel) { return '<option value="' + U.esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + U.esc(label) + '</option>'; }

  function fillSelects() {
    const all = D.structures.concat(D.specs || []);
    const projects = [...new Set(all.map(s => s.project).filter(Boolean))].sort();
    $('f-project').innerHTML = opt('', 'All projects', state.project) + projects.map(p => opt(p, p, state.project)).join('');

    const areas = [...new Set(all.filter(s => !state.project || s.project === state.project).map(s => s.area))].sort();
    $('f-area').innerHTML = opt('', state.project ? 'All areas in project' : 'All project areas', state.area) + areas.map(a => opt(a, a, state.area)).join('');

    const years = [...new Set(D.structures.map(s => s.year).filter(Boolean))].sort().reverse();
    $('f-year').innerHTML = opt('', 'All years', state.year) + years.map(y => opt(y, y, state.year)).join('');

    const types = [...U.countBy(D.structures, s => s.type)].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    $('f-type').innerHTML = opt('', 'All structure types', state.type) + types.map(t => opt(t, t, state.type)).join('');
    ['project', 'area', 'year', 'type'].forEach(k => $('f-' + k).classList.toggle('on', !!state[k]));
    $('f-reset').hidden = !(state.project || state.area || state.year || state.type);
  }

  // ---------- Sidebar ----------
  // One entry per project area: polygon and/or as-built structures and/or design specs.
  function areaIndex(structs, specs) {
    const idx = new Map();
    const get = (area, project) => {
      if (!idx.has(area)) idx.set(area, { area, project: project || null, structs: [], specs: [], poly: null });
      const r = idx.get(area); if (!r.project && project) r.project = project;
      return r;
    };
    D.areas.forEach(f => { const p = f.properties; if (p.Area_Name) get(p.Area_Name, p.Project_Name).poly = f; });
    structs.forEach(s => get(s.area, s.project).structs.push(s));
    specs.forEach(sp => get(sp.area, sp.project).specs.push(sp));
    return idx;
  }

  function areaCard(r) {
    const img = D.areaImages && D.areaImages.get(r.area);
    const photos = r.structs.reduce((n, s) => n + s.photos.length, 0);
    const yrs = U.yearRange(new Set(r.structs.map(s => s.year)));
    const todo = r.specs.filter(sp => sp.status === 'todo').length;
    // Structure stats only when restoration structures are mapped here; many areas are monitoring-only
    const sub = r.structs.length
      ? r.structs.length + ' structures' + (yrs ? ' · ' + yrs : '') + (photos ? ' · ' + photos + ' photos' : '')
      : '';
    return '<button class="area-card' + (state.area === r.area ? ' active' : '') + (img ? '' : ' no-img') +
      '" data-project="' + U.esc(r.project || 'Other') + '" data-area="' + U.esc(r.area) + '">' +
      '<span class="ac-img">' + (img ? '<img loading="lazy" decoding="async" alt="" src="' + U.sized(img, 480) + '" srcset="' + U.sized(img, 480) + ' 1x, ' + U.sized(img, 900) + ' 2x">' : '') +
      '<span class="ac-name">' + U.esc(r.area) + '</span></span>' +
      '<span class="ac-body">' + (sub ? '<span class="area-sub">' + sub + '</span>' : '') + PX.context.cardHtml(r.area) +
      (todo ? '<span class="ac-todo"><b>' + todo + '</b> spec' + (todo === 1 ? '' : 's') + ' need construction</span>' : '') +
      '</span></button>';
  }

  function renderSidebar() {
    const q = ($('area-search').value || '').trim().toLowerCase();
    const structs = filterStructures(false);
    const specs = filterSpecs();
    const idx = areaIndex(structs, specs);

    const groups = new Map();
    idx.forEach(r => {
      if (state.project && r.project !== state.project) return;
      if ((state.year || state.type) && !r.structs.length) return;
      const k = r.project || 'Other';
      if (q && !r.area.toLowerCase().includes(q) && !k.toLowerCase().includes(q)) return;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });

    const html = [...groups.keys()].sort().map(proj => {
      const list = groups.get(proj).sort((a, b) =>
        (b.structs.length + b.specs.length) - (a.structs.length + a.specs.length) || a.area.localeCompare(b.area));
      return '<div class="proj-group"><button class="proj-head' + (state.project === proj ? ' active' : '') + '" data-project="' + U.esc(proj) + '"><span>' + U.esc(proj) + '</span></button>' +
        '<div class="area-cards">' + list.map(areaCard).join('') + '</div></div>';
    }).join('');
    $('area-list').innerHTML = html || '<p class="muted pad">No project areas match.</p>';
    renderSummary(structs, specs);
  }

  // Coloured pill: number (optional) + label
  const pill = (cls, num, label, title) => '<span class="pill ' + cls + '"' + (title ? ' title="' + U.esc(title) + '"' : '') + '>' +
    (num != null && num !== '' ? '<b>' + num + '</b> ' : '') + U.esc(label) + '</span>';
  const boxHead = (title, sub) => '<div class="sb-head"><h3>' + title + '</h3>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';

  function renderSummary(structs, specs) {
    const box = $('area-summary');
    if (!state.area && !state.project) { box.hidden = true; return; }
    box.hidden = false;
    const photos = filterPhotos(structs);
    const dates = structs.map(s => s.dateBuilt).filter(Boolean);
    const first = state.area && dates.length ? Math.min.apply(null, dates) : null;
    const img = state.area && D.areaImages && D.areaImages.get(state.area);
    const types = [...U.countBy(structs, s => s.type)].sort((a, b) => b[1] - a[1]);
    const max = types.length ? types[0][1] : 1;
    const years = U.yearRange(new Set(structs.map(s => s.year)));
    const monitored = structs.filter(s => s.key).length;
    const ds = PX.design.enabled() && specs.length ? PX.design.summarize(specs) : null;
    const todoSpecs = specs.filter(sp => sp.status === 'todo');
    const treatedMi = D.treatments ? PX.treatment.sum(filterTreatments(true)) : 0;

    // LTPBR Implementation: what has been built (as-built layer)
    const impl = structs.length
      ? '<div class="sum-box b-impl">' + boxHead('LTPBR Implementation', 'As-built structures mapped in the field') +
        '<div class="pills">' + pill('p-navy', structs.length.toLocaleString(), structs.length === 1 ? 'structure' : 'structures') +
        (treatedMi ? pill('p-miles', PX.treatment.fmt(treatedMi), 'miles treated', 'Linear miles of new channel treated with LTPBR structures (all seasons; excludes maintenance)') : '') +
        (years ? pill('p-river', '', 'Built ' + years) : '') +
        (photos.length ? pill('p-gold', photos.length.toLocaleString(), photos.length === 1 ? 'photo' : 'photos') : '') +
        (monitored ? pill('p-meadow', monitored, 'monitored', 'Structures revisited and re-photographed over the years') : '') +
        (first ? pill('p-soft', '', 'First built ' + U.fmtDate(first)) : '') + '</div>' +
        '<div class="type-bars">' + types.slice(0, 6).map(([t, n]) =>
          '<div class="tb"><span>' + U.esc(t) + '</span><div><i style="width:' + Math.max(4, 100 * n / max) + '%;background:' + PX.map.colorFor(t) + '"></i></div><b>' + n + '</b></div>').join('') + '</div></div>'
      : '';

    // Structure Designs: unbuilt field-fit specs (design layer)
    const design = ds && ds.todo
      ? '<div class="sum-box b-design">' + boxHead('Structure Designs', 'New structure design and maintenance specifications') +
        '<div class="pills">' + pill('p-amber', ds.todo, ds.todo === 1 ? 'new build or maintenance ticket' : 'new build or maintenance tickets') +
        pill('p-amber-soft', ds.structures.toLocaleString(), ds.structures === 1 ? 'structure' : 'structures') +
        (ds.posts ? pill('p-soft', '~' + ds.posts.toLocaleString(), 'posts') : '') +
        (ds.done ? pill('p-meadow', ds.done.toLocaleString(), 'completed') : '') + '</div>' +
        '<div class="pills">' + PX.design.typesIn(todoSpecs).map(t =>
          '<span class="pill p-type" style="--c:' + PX.design.colorFor(t) + '"><b>' + todoSpecs.filter(sp => sp.specType === t).length + '</b> ' + U.esc(t) + '</span>').join('') + '</div>' +
        '<button class="sb-link" data-goto="stats" data-show="needs">See the designs in Build stats →</button></div>'
      : '';

    // Repeat Photo Points in this project / area
    const ppHere = D.photoPoints ? filterPhotoPoints() : [];
    const pps = ppHere.length ? PX.photoPoints.summarize(ppHere) : null;
    const ppBox = pps
      ? '<div class="sum-box b-pp">' + boxHead('Repeat Photo Points', 'The same view re-photographed over the years') +
        '<div class="pills">' + pill('p-coral', pps.points, pps.points === 1 ? 'photo point' : 'photo points') +
        (pps.photos ? pill('p-gold', pps.photos.toLocaleString(), pps.photos === 1 ? 'repeat photo' : 'repeat photos') : '') +
        (pps.years ? pill('p-river', '', pps.years) : '') + '</div>' +
        '<button class="sb-link pp-goto">Browse the photo time series →</button></div>'
      : '';

    box.classList.toggle('has-hero', !!img);
    box.innerHTML =
      (img ? '<div class="sum-hero"><img src="' + U.sized(img, 900) + '" alt=""></div>' : '') +
      '<div class="sum-head"><div><small>' + U.esc(state.area ? (state.project || '') : 'Project') + '</small><h2>' + U.esc(state.area || state.project) + '</h2></div>' +
      '<button class="icon-btn" id="sum-clear" title="Clear selection" aria-label="Clear selection">✕</button></div>' +
      (state.area ? PX.context.detailHtml(state.area) : '') +
      impl + design + ppBox +
      (photos.length ? '<div class="strip">' + photos.slice(0, 8).map((p, i) => '<img loading="lazy" src="' + U.sized(p.url, 240) + '" data-i="' + i + '" alt="">').join('') + '</div>' : '') +
      '<div class="sum-actions">' + (photos.length ? '<button class="btn btn-primary btn-sm" data-goto="photos">All photos</button>' : '') +
      (structs.length ? '<button class="btn btn-sm" data-goto="stats" data-show="">Build stats</button>' : '') + '</div>';
    $('sum-clear').onclick = () => setState({ project: '', area: '' }, { fit: 'home' });
    box.querySelectorAll('.strip img').forEach((im, i) => {
      PX.photos.attachDrag(im, photos[i]);
      im.onclick = () => PX.photos.openLightbox(photos, i);
    });
    box.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => {
      const patch = { view: b.dataset.goto };
      if ('show' in b.dataset) patch.show = b.dataset.show;
      setState(patch);
    });
  }

  // ---------- Sidebar tabs: Project areas | Native trout | Photo points ----------
  function renderSide() {
    const fishOn = state.side === 'fish', ppOn = state.side === 'pp';
    document.querySelectorAll('#side-tabs button').forEach(b => {
      const on = b.dataset.side === state.side;
      b.classList.toggle('active', on); b.setAttribute('aria-selected', on);
    });
    $('side-areas').hidden = fishOn || ppOn;
    $('side-fish').hidden = !fishOn;
    $('side-pp').hidden = !ppOn;
    const sp = fishOn && state.fish ? PX.species.get(state.fish) : null;
    PX.map.highlightFish(sp ? PX.species.areasFor(sp.id).map(a => a.area) : null);
    if (ppOn) renderPP();
    if (!fishOn) return;
    $('fish-report').hidden = !sp;
    $('fish-list').hidden = !!sp;
    if (sp) $('fish-report').innerHTML = PX.species.reportHtml(sp.id);
    else $('fish-list').innerHTML = PX.species.listHtml('');
  }

  // Photo points tab: list of points (cards) or one point's detail
  function renderPP() {
    $('pp-show').checked = state.ppMap;
    if (!D.photoPoints) {
      $('pp-detail').hidden = true; $('pp-list').hidden = false; $('pp-search').hidden = true;
      $('pp-list').innerHTML = '<p class="muted pad">' + (ppError ? 'Photo points could not be loaded from ArcGIS Online right now.' : 'Loading photo points…') + '</p>';
      return;
    }
    const list = filterPhotoPoints();
    const pp = state.pp ? PX.photoPoints.get(state.pp) : null;
    $('pp-detail').hidden = !pp; $('pp-list').hidden = !!pp; $('pp-search').hidden = !!pp;
    if (pp) $('pp-detail').innerHTML = PX.photoPoints.detailHtml(pp, list);
    else $('pp-list').innerHTML = PX.photoPoints.listHtml(list, $('pp-search').value, state.project || state.area ? placeLabel() : '');
  }

  // Zoom out to every project area where the chosen trout occurs (area markers stay visible at zoom 11)
  function fitFish() {
    const names = new Set(PX.species.areasFor(state.fish).map(a => a.area));
    if (!names.size) return;
    PX.map.fitTo(PX.map.boundsOfAreas(D.areas.filter(f => names.has(f.properties.Area_Name))), 11);
  }

  // ---------- Views ----------
  function showView() {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === state.view));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + state.view));
    document.body.dataset.view = state.view;
    $('back-btn').hidden = state.view === 'map';
    if (state.view === 'map') PX.map.invalidate();
  }

  function render(opts) {
    opts = opts || {};
    fillSelects();
    showView();
    const structs = filterStructures(false);

    PX.map.setStructures(structs);
    const specs = filterSpecs();
    if (D.specs) PX.map.setSpecs(specs);
    PX.map.highlight(state.project, state.area);
    if (D.photoPoints) {
      const ppList = filterPhotoPoints();
      if (state.pp && !ppList.some(pp => String(pp.oid) === String(state.pp))) state.pp = '';
      PX.map.setPhotoPoints(ppList);
      PX.map.showPhotoPoints(state.ppMap);
      PX.map.highlightPhotoPoint(state.pp);
    }
    renderSidebar();
    renderSide();

    if (state.view === 'photos') PX.photos.renderGrid(filterPhotos(structs), selectionLabel());
    if (state.view === 'stats') {
      // Two panels: as-built build statistics, or structure designs needing construction
      const needs = !!D.specs && state.show === 'needs';
      $('stats-switch').hidden = !D.specs;
      $('stats-switch').querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.show === 'needs') === needs));
      $('stats-built').hidden = needs;
      if (needs) PX.design.renderStats(specs, placeLabel());
      else {
        PX.design.hide();
        const miles = D.treatments ? { list: filterTreatments(false), all: filterTreatments(true), typeFiltered: !!state.type } : null;
        PX.stats.render(filterStructures(true), structs, filterPhotos(structs), selectionLabel(), miles);
      }
    }

    // Zoom to selection when it changes
    const key = state.project + '|' + state.area;
    if (opts.fit === 'home') { PX.map.home(); lastFit = key; }
    else if (key !== lastFit && (state.area || state.project)) {
      const polys = D.areas.filter(f => state.area ? f.properties.Area_Name === state.area : f.properties.Project_Name === state.project);
      const pts = PX.map.boundsOfAreas(polys).concat(structs.map(s => [s.lat, s.lng]), specs.map(s => [s.lat, s.lng]));
      PX.map.fitTo(pts, state.area ? 17 : 14);
      lastFit = key;
    }
    const fishKey = state.side === 'fish' ? state.fish : '';
    if (fishKey && fishKey !== lastFishFit && state.view === 'map') fitFish();
    lastFishFit = fishKey;
    if (D.photoPoints && state.pp && state.pp !== lastPPFit && state.view === 'map') PX.map.focusPhotoPoint(state.pp);
    if (D.photoPoints) lastPPFit = state.pp;
    writeHash();
  }

  function revealDetails() {
    const sb = $('sidebar');
    if (sb) sb.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setState(patch, opts) {
    const prevView = state.view, prevArea = state.area, prevProject = state.project, prevFish = state.fish, prevSide = state.side, prevPP = state.pp;
    if ('project' in patch && !('area' in patch) && patch.project !== state.project) patch.area = '';
    if ('pp' in patch) { patch.pp = patch.pp ? String(patch.pp) : ''; if (patch.pp && !('side' in patch)) patch.side = 'pp'; }
    // Choosing a project or area (map, cards, tables, species report) shows the Project areas tab.
    // The Photo points tab stays open instead: its list follows the project / area filters.
    if (!('side' in patch) && state.side !== 'pp' && ((patch.area && patch.area !== state.area) || (patch.project && patch.project !== state.project))) patch.side = 'areas';
    Object.assign(state, patch);
    // Opening the Photo points tab (until the visitor toggles the layer) or choosing a point shows the points on the map
    if ((state.side === 'pp' && prevSide !== 'pp' && !ppTouched) || (state.pp && state.pp !== prevPP)) state.ppMap = true;
    // keep project consistent with area
    if (state.view === 'plan') { state.view = 'stats'; state.show = 'needs'; }   // old Build plan links
    if (state.area && !state.project) {
      const s = D.structures.find(x => x.area === state.area) || (D.specs || []).find(x => x.area === state.area);
      const f = D.areas.find(x => x.properties.Area_Name === state.area);
      state.project = (s && s.project) || (f && f.properties.Project_Name) || '';
    }
    // A view change adds a history entry, so the browser / phone back button returns to the map
    if (state.view !== prevView) { navPush = true; leftMapByTab = prevView === 'map'; }
    else if (state.fish !== prevFish || state.side !== prevSide || state.pp !== prevPP) navPush = true;   // browser back steps out of a species report / photo point
    render(opts);
    if (state.side === 'fish' && (state.fish !== prevFish || prevSide !== 'fish')) {
      const card = !state.fish && prevFish && document.querySelector('.fish-card[data-fish="' + prevFish + '"]');
      if (card) card.scrollIntoView({ block: 'center' }); else revealDetails();
    }
    if (state.side === 'pp' && (state.pp !== prevPP || prevSide !== 'pp')) {
      const card = !state.pp && prevPP && document.querySelector('.pp-card[data-pp="' + prevPP + '"]');
      if (card) card.scrollIntoView({ block: 'center' }); else revealDetails();
    }
    if ((state.area && state.area !== prevArea) || (state.project && !state.area && state.project !== prevProject)) revealDetails();
  }

  // ---------- URL hash (shareable links) ----------
  const HASH_KEYS = ['view', 'project', 'area', 'year', 'type', 'show', 'side', 'fish', 'pp'];
  let navPush = false, leftMapByTab = false;
  function writeHash() {
    const p = new URLSearchParams();
    HASH_KEYS.forEach(k => {
      if (!state[k] || (k === 'view' && state[k] === 'map')) return;
      if (k === 'side' && state.side === 'areas' && !state.fish) return;   // default tab; written only to keep a species with the areas tab open
      if (k === 'side' && state.side === 'fish' && state.fish) return;     // #fish=<id> alone opens the Native trout tab
      if (k === 'side' && state.side === 'pp' && state.pp) return;         // #pp=<OBJECTID> alone opens the Photo points tab
      if (k === 'pp' && state.side !== 'pp') return;
      p.set(k, state[k]);
    });
    const h = p.toString();
    const url = h ? '#' + h : location.pathname + location.search;
    if (navPush) history.pushState(null, '', url); else history.replaceState(null, '', url);
    navPush = false;
  }
  function readHash(reset) {
    const p = new URLSearchParams(location.hash.slice(1));
    HASH_KEYS.forEach(k => { if (p.get(k)) state[k] = p.get(k); else if (reset) state[k] = k === 'view' ? 'map' : ''; });
    if (!p.get('side')) state.side = state.pp ? 'pp' : state.fish ? 'fish' : 'areas';
    if (state.side !== 'fish' && !(state.side === 'pp' && PX.photoPoints.enabled())) state.side = 'areas';
    if (state.fish && !PX.species.get(state.fish)) state.fish = '';
    if (state.view === 'plan') { state.view = 'stats'; state.show = 'needs'; }   // the Build plan tab became a Build stats panel
  }

  // ---------- Wiring ----------
  function wire() {
    document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => setState({ view: b.dataset.view }));
    // Step back in history when we came from the map, so the browser back button stays in step
    $('back-btn').onclick = () => { if (leftMapByTab) { leftMapByTab = false; history.back(); } else setState({ view: 'map' }); };
    window.addEventListener('popstate', () => { if (!D) return; readHash(true); leftMapByTab = false; render(); });
    $('f-project').onchange = e => setState({ project: e.target.value });
    $('f-area').onchange = e => setState({ area: e.target.value });
    $('f-year').onchange = e => setState({ year: e.target.value });
    $('f-type').onchange = e => setState({ type: e.target.value });
    $('stats-switch').addEventListener('click', e => {
      const b = e.target.closest('button[data-show]'); if (b) setState({ show: b.dataset.show });
    });
    $('f-reset').onclick = () => setState({ project: '', area: '', year: '', type: '' }, { fit: 'home' });
    $('area-search').oninput = renderSidebar;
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
    ['stats-table', 'miles-table'].forEach(id => $(id).addEventListener('click', e => {
      const a = e.target.closest('a[data-area]');
      if (a) { e.preventDefault(); setState({ area: a.dataset.area, project: '' }); }
    }));
    $('sidebar-toggle').onclick = () => document.body.classList.toggle('sidebar-open');
    // Sidebar tabs and the Native trout tab
    $('side-tabs').addEventListener('click', e => {
      const b = e.target.closest('button[data-side]');
      if (b) setState({ side: b.dataset.side, view: 'map' });
    });
    PX.species.wire($('fish-list'), $('fish-report'), {
      onSelect: id => setState({ side: 'fish', fish: id }),
      onRedraw: () => renderSide(),
      onArea: (project, area) => {
        setState({ side: 'areas', project, area });
        if (window.innerWidth < 800) document.body.classList.add('sidebar-open');
      },
      onFit: () => { if (window.innerWidth < 800) document.body.classList.remove('sidebar-open'); fitFish(); },
    });
    // Native trout pills in an area's details open that species' report; the photo points box opens that tab
    $('area-summary').addEventListener('click', e => {
      const b = e.target.closest('.fish-link[data-fish]');
      if (b) setState({ side: 'fish', fish: b.dataset.fish });
      if (e.target.closest('.pp-goto')) setState({ side: 'pp', pp: '' });
    });
    // Photo points tab
    PX.photoPoints.wire($('pp-list'), $('pp-detail'), {
      onSelect: oid => setState({ side: 'pp', pp: oid, view: 'map' }),
      onArea: (project, area) => setState({ side: 'pp', project, area }),
      onZoom: oid => { if (window.innerWidth < 800) document.body.classList.remove('sidebar-open'); PX.map.focusPhotoPoint(oid); },
      current: () => (state.pp ? PX.photoPoints.get(state.pp) : null),
    });
    $('pp-search').oninput = renderPP;
    $('pp-show').onchange = e => { ppTouched = true; setState({ ppMap: e.target.checked }); };
    $('about-btn').onclick = () => { $('about').hidden = false; };
    $('about-close').onclick = () => { $('about').hidden = true; };
    window.addEventListener('resize', () => { PX.stats.resize(); PX.design.resize(); });
  }

  // Summary used by the map hover cards (all structures, ignoring filters)
  const infoCache = new Map();
  function areaInfo(area) {
    if (!D) return null;
    if (infoCache.has(area)) return infoCache.get(area);
    const ss = D.structures.filter(s => s.area === area);
    const f = D.areas.find(x => x.properties.Area_Name === area);
    const ctx = PX.context.get(area);
    const info = {
      project: (f && f.properties.Project_Name) || (ss[0] && ss[0].project) || '',
      structures: ss.length,
      years: U.yearRange(new Set(ss.map(s => s.year))),
      photos: ss.reduce((n, s) => n + s.photos.length, 0),
      img: D.areaImages && D.areaImages.get(area),
      subwatershed: ctx && ctx.subwatersheds[0] ? ctx.subwatersheds[0].name : '',
      salmonids: ctx ? ctx.salmonids : [],
    };
    infoCache.set(area, info);
    return info;
  }

  async function start() {
    PX.map.init({
      areaInfo,
      onAreaClick: (project, area) => {
        if (area !== state.area) setState({ project, area });
        else if (state.side !== 'areas') setState({ side: 'areas' });
        else revealDetails();
        if (window.innerWidth < 800) document.body.classList.add('sidebar-open');   // phones: show the details
      },
      onPhotoPointClick: oid => {
        setState({ side: 'pp', pp: oid });
        if (window.innerWidth < 800) document.body.classList.add('sidebar-open');
      },
      onPhotoPointsToggle: on => { ppTouched = true; if (on !== state.ppMap) setState({ ppMap: on }); },
      onOpenStructurePhotos: oid => {
        const s = D.structures.find(x => x.oid === oid);
        if (s && s.photos.length) PX.photos.openLightbox(s.photos, 0);
      },
    });
    PX.photos.init();
    $('pp-tab').hidden = !PX.photoPoints.enabled();
    wire();
    readHash();
    try {
      D = await PX.data.load(msg => { $('loading-msg').textContent = msg; });
    } catch (e) {
      console.error(e);
      $('loading-msg').innerHTML = 'Could not load data from ArcGIS Online.<br><small>' + U.esc(e.message) + '</small>';
      return;
    }
    try { await PX.context.load(D.areas); }
    catch (e) { console.warn('[PX] project area context unavailable', e); }
    PX.species.index(D.areas.map(f => ({ area: f.properties.Area_Name, project: f.properties.Project_Name })));
    D.specs = null;
    if (PX.design.enabled()) {
      try {
        $('loading-msg').textContent = 'Loading design specs…';
        D.specs = await PX.design.load();
        PX.map.enableSpecs(true);
        document.body.classList.add('has-design');
        PX.design.init({
          onArea: area => setState({ area, project: '' }),
          onZoom: oid => { setState({ view: 'map' }); PX.map.focusSpec(oid); },
        });
      } catch (e) { console.warn('[PX] design specs unavailable', e); D.specs = null; }
    }
    D.treatments = null;
    if (PX.treatment.enabled()) {
      try {
        $('loading-msg').textContent = 'Loading treatment distances…';
        D.treatments = await PX.treatment.load();
        PX.treatment.init();
        const known = new Set(D.areas.map(f => f.properties.Area_Name));
        const odd = [...new Set(D.treatments.map(r => r.area))].filter(a => !known.has(a));
        if (odd.length) console.warn('[PX] treatment distance: Area_Name not in Project Areas (QAQC): ' + odd.join(', '));
      } catch (e) { console.warn('[PX] treatment distances unavailable', e); D.treatments = null; }
    }
    PX.map.setAreas(D.areas);
    $('data-stamp').textContent = 'Live from ArcGIS Online · loaded ' + D.loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('loading').hidden = true;
    lastFit = '';
    render();
    if (PX.photoPoints.enabled()) loadPhotoPoints();   // in the background: the map is usable meanwhile
  }

  async function loadPhotoPoints() {
    try {
      const list = await PX.photoPoints.load();
      // Project_Areas is the authority for names: take each point's project from its area
      const projOf = new Map(D.areas.map(f => [f.properties.Area_Name, f.properties.Project_Name]));
      list.forEach(pp => { if (projOf.get(pp.area)) pp.project = projOf.get(pp.area); });
      const nat = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { numeric: true });
      list.sort((a, b) => nat(a.project, b.project) || nat(a.area, b.area) || nat(a.number, b.number) || nat(a.name, b.name));
      const odd = [...new Set(list.map(pp => pp.area))].filter(a => !projOf.has(a));
      if (odd.length) console.warn('[PX] photo points: Area_Name not in Project Areas (QAQC): ' + odd.join(', '));
      D.photoPoints = list;
      PX.map.enablePhotoPoints();
      if ((state.side === 'pp' || state.pp) && !ppTouched) state.ppMap = true;   // opened from a #pp= / photo points link
    } catch (e) { console.warn('[PX] photo points unavailable', e); ppError = true; D.photoPoints = null; }
    render();
  }

  window.addEventListener('DOMContentLoaded', start);
})();
