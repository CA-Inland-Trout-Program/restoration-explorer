/* Native trout: sidebar "Native trout" tab with species cards and a species report.
 * Content lives in js/species_data.js. Project areas are linked to a species through the PISCES native fish
 * table (PX.context), plus any alsoAreas listed by hand in species_data.js.
 */
(function () {
  const U = PX.util;
  const DATA = PX.speciesData || [];
  const GROUPS = PX.speciesGroups || [];
  const byId = new Map(DATA.map(s => [s.id, s]));
  const byName = new Map();
  DATA.forEach(s => [s.name].concat(s.pisces || []).forEach(n => byName.set(n.toLowerCase(), s.id)));
  const areasOf = new Map();   // species id -> [{ area, project }]
  let formIdx = 0, lastId = '';

  // SOS II scale (Moyle et al. 2017): 0 extinct, 1-1.9 critical, 2-2.9 high, 3-3.9 moderate, 4-5 low concern
  function concern(score) {
    if (score == null) return { key: 'none', label: 'Not scored' };
    if (score < 2) return { key: 'critical', label: 'Critical concern' };
    if (score < 3) return { key: 'high', label: 'High concern' };
    if (score < 4) return { key: 'moderate', label: 'Moderate concern' };
    return { key: 'low', label: 'Low concern' };
  }

  // Build species -> project areas from the PISCES context table. areas: [{ area, project }]
  function index(areas) {
    areasOf.clear();
    DATA.forEach(s => areasOf.set(s.id, []));
    const seen = new Set();
    areas.forEach(a => {
      if (!a.area || seen.has(a.area)) return;
      seen.add(a.area);
      const ctx = PX.context.get(a.area);
      const ids = new Set((ctx ? ctx.salmonids : []).map(n => byName.get(n.toLowerCase())).filter(Boolean));
      DATA.forEach(s => { if ((s.alsoAreas || []).includes(a.area)) ids.add(s.id); });
      ids.forEach(id => areasOf.get(id).push(a));
    });
    areasOf.forEach(list => list.sort((x, y) => (x.project || '').localeCompare(y.project || '') || x.area.localeCompare(y.area)));
  }

  const get = id => byId.get(id) || null;
  const idFor = name => byName.get(String(name || '').toLowerCase()) || '';
  const areasFor = id => areasOf.get(id) || [];

  const statusChip = st => '<span class="fs fs-' + st.kind + '" title="' + U.esc(st.label) + '">' + U.esc(st.code || st.label) + '</span>';

  // ---------- Card list ----------
  function listHtml(selected) {
    const intro = '<div class="fish-intro">' +
      '<small>Native trout</small><h2>California\'s 11 Heritage Trout</h2>' +
      '<p>Each evolved in its own isolated drainage. LTPBR rebuilds the wet meadows, connected floodplains and complex stream channels these fish depend on. Choose a trout to see its status and where Trout Unlimited works for it.</p></div>';
    return intro + GROUPS.map(g => {
      const list = DATA.filter(s => s.group === g.id);
      if (!list.length) return '';
      return '<div class="fish-group"><div class="fg-head"><b>' + U.esc(g.label) + '</b><small>' + U.esc(g.blurb) + '</small></div>' +
        '<div class="fish-cards">' + list.map(s => cardHtml(s, selected)).join('') + '</div></div>';
    }).join('') +
      '<p class="ctx-src fish-src">Status and scores: CDFW, USFWS and State of the Salmonids II (Moyle et al. 2017). Project areas: CDFW PISCES ranges by subwatershed.</p>';
  }

  function cardHtml(s, selected) {
    const c = concern(s.sos), n = areasFor(s.id).length;
    return '<button type="button" class="fish-card g-' + U.esc(s.group) + (s.id === selected ? ' active' : '') + '" data-fish="' + U.esc(s.id) + '">' +
      '<span class="fc-art"><img src="' + U.esc(s.img) + '" alt="" loading="lazy" decoding="async"></span>' +
      '<span class="fc-body"><span class="fc-name">' + U.esc(s.name) + '</span>' +
      '<span class="fc-sci">' + U.esc(s.sci) + '</span>' +
      '<span class="fc-tags">' + s.status.filter(st => st.code).map(statusChip).join('') +
      '<span class="fs fs-c c-' + c.key + '" title="State of the Salmonids II (2017)' + (s.sos != null ? ': ' + s.sos + ' of 5' : '') + '"><i></i>' + U.esc(c.label) + '</span>' +
      (n ? '<span class="fs fs-areas" title="Project areas in this explorer">' + n + ' area' + (n === 1 ? '' : 's') + '</span>' : '') +
      '</span></span></button>';
  }

  // ---------- Species report ----------
  function reportHtml(id) {
    const s = get(id); if (!s) return '';
    if (id !== lastId) { formIdx = 0; lastId = id; }
    const i = DATA.indexOf(s);
    const prev = DATA[(i + DATA.length - 1) % DATA.length], next = DATA[(i + 1) % DATA.length];
    const g = GROUPS.find(x => x.id === s.group);
    const c = concern(s.sos);
    const forms = s.forms || null;
    const img = forms ? forms[formIdx].img : s.img;
    const areas = areasFor(s.id);

    const meter = s.sos != null
      ? '<div class="sos c-' + c.key + '"><div class="sos-top"><b>' + U.esc(c.label) + '</b><span>' + s.sos.toFixed(1) + ' / 5</span></div>' +
        '<div class="sos-track"><i style="left:' + (100 * s.sos / 5) + '%"></i></div>' +
        '<div class="sos-scale"><span>Extinct</span><span>Critical</span><span>High</span><span>Moderate</span><span>Low</span></div>' +
        '<small>State of the Salmonids II (2017) status score: lower means closer to extinction in California.</small></div>'
      : '<div class="sos c-none"><div class="sos-top"><b>Not scored</b></div><small>Not assessed in State of the Salmonids II (2017).</small></div>';

    const row = (label, text) => '<div class="pg"><span class="pg-label">' + label + '</span><p class="fr-text">' + U.esc(text) + '</p></div>';

    const byProject = new Map();
    areas.forEach(a => { const k = a.project || 'Other'; if (!byProject.has(k)) byProject.set(k, []); byProject.get(k).push(a); });
    const areaBox = '<div class="sum-box b-fish-areas">' +
      '<div class="sb-head"><h3>Where TU restores its habitat</h3><small>' +
      (areas.length ? areas.length + ' project area' + (areas.length === 1 ? '' : 's') + ' in this explorer' : 'No project areas in this explorer yet') + '</small></div>' +
      [...byProject].map(([proj, list]) => '<div class="pg"><span class="pg-label">' + U.esc(proj) + '</span><div class="pills">' +
        list.map(a => '<button type="button" class="pill p-area-link" data-area="' + U.esc(a.area) + '" data-project="' + U.esc(a.project || '') + '">' + U.esc(a.area) + '</button>').join('') +
        '</div></div>').join('') +
      (areas.length ? '<button type="button" class="sb-link fish-fit">Show these areas on the map →</button>' : '') +
      '</div>';

    return '<div class="fr-hero g-' + U.esc(s.group) + '">' +
      '<button type="button" class="fr-nav prev" data-fish="' + U.esc(prev.id) + '" aria-label="Previous trout: ' + U.esc(prev.name) + '" title="' + U.esc(prev.name) + '">‹</button>' +
      '<img class="fr-img" src="' + U.esc(img) + '" alt="Illustration of a ' + U.esc(s.name) + (forms ? ', ' + U.esc(forms[formIdx].label.toLowerCase()) : '') + '">' +
      '<button type="button" class="fr-nav next" data-fish="' + U.esc(next.id) + '" aria-label="Next trout: ' + U.esc(next.name) + '" title="' + U.esc(next.name) + '">›</button>' +
      '<button type="button" class="icon-btn fr-close" aria-label="Back to all trout" title="All trout">✕</button>' +
      (forms ? '<div class="fr-forms seg">' + forms.map((f, k) => '<button type="button" data-form="' + k + '"' + (k === formIdx ? ' class="active"' : '') + '>' + U.esc(f.label) + '</button>').join('') + '</div>' : '') +
      '<span class="fr-count">' + (i + 1) + ' of ' + DATA.length + '</span>' +
      '</div>' +
      '<div class="fr-head"><small>' + U.esc(g ? g.label : '') + '</small><h2>' + U.esc(s.name) + '</h2>' +
      '<p class="fr-sci"><i>' + U.esc(s.sci) + '</i>' + (s.formerly ? ' <span>formerly <i>' + U.esc(s.formerly) + '</i></span>' : '') + '</p></div>' +
      '<div class="sum-box b-fish-status"><div class="sb-head"><h3>Conservation status</h3></div>' +
      '<div class="pills">' + s.status.map(st => '<span class="pill p-st-' + st.kind + '">' + U.esc(st.label) + '</span>').join('') +
      '<span class="pill p-heritage" title="One of the 11 native trout in CDFW\'s Heritage Trout Program">Heritage Trout</span></div>' +
      (s.statusNote ? '<p class="fr-note">' + U.esc(s.statusNote) + '</p>' : '') + meter + '</div>' +
      '<div class="sum-box b-fish-facts"><div class="sb-head"><h3>Field notes</h3></div>' +
      row('Size', s.size) + row('In California', s.range) + row('Why it\'s at risk', s.summary) + '</div>' +
      areaBox +
      '<p class="ctx-src">Sources: CDFW species accounts, USFWS listing records, State of the Salmonids II (Moyle et al. 2017). ' +
      'Project areas are where CDFW PISCES maps this fish in the subwatershed. ' +
      (s.cdfw ? '<a href="' + U.esc(s.cdfw) + '" target="_blank" rel="noopener">More about this trout from CDFW ↗</a>' : '') + '</p>';
  }

  // handlers: { onSelect(id), onArea(project, area), onFit(id) }
  function wire(listEl, reportEl, h) {
    listEl.addEventListener('click', e => {
      const b = e.target.closest('[data-fish]'); if (b) h.onSelect(b.dataset.fish);
    });
    reportEl.addEventListener('click', e => {
      const t = e.target;
      const f = t.closest('[data-form]');
      if (f) { formIdx = +f.dataset.form; h.onRedraw(); return; }
      const nav = t.closest('[data-fish]'); if (nav) { h.onSelect(nav.dataset.fish); return; }
      if (t.closest('.fr-close')) { h.onSelect(''); return; }
      const a = t.closest('[data-area]'); if (a) { h.onArea(a.dataset.project, a.dataset.area); return; }
      if (t.closest('.fish-fit')) h.onFit();
    });
  }

  PX.species = { index, get, idFor, areasFor, listHtml, reportHtml, wire, all: () => DATA.slice() };
})();
