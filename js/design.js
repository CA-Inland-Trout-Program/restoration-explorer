/* Design layer: Field Fit Structure Specs (what is planned) compared with As-Built Structures
 * (what is on the ground). Builds the "Build plan" view, the spec markers on the map, and the
 * downloads crews take to the field (CSV, GPX).
 *
 * Status of each spec:
 *   - with config.design.fields.status set: read from that field (builtValues)
 *   - otherwise: matched to the nearest as-built structure in the same project area within
 *     config.design.matchMeters (each as-built can satisfy one spec only).
 * As-built structures not matched to any spec are reported as "added in the field".
 */
(function () {
  const C = PX.config;
  const U = PX.util;
  const DC = C.design || {};
  const F = DC.fields || {};

  const enabled = () => !!DC.url;
  const clean = v => (typeof v === 'string' ? v.trim() : v) || null;

  // ---------- Load + match ----------
  async function load(structures) {
    if (!enabled()) return null;
    const outFields = await PX.data.fieldsFor(DC.url, Object.values(F));
    const feats = await PX.data.queryAll(DC.url, {
      outFields: outFields.join(','), returnGeometry: true, orderByFields: F.oid,
    });

    const specs = [];
    for (const f of feats) {
      const a = f.attributes;
      if (!f.geometry) continue;
      const sp = {
        oid: a[F.oid],
        project: clean(F.project && a[F.project]),
        area: clean(F.area && a[F.area]),
        reach: clean(F.reach && a[F.reach]),
        type: clean(F.type && a[F.type]) || 'Unspecified',
        L: F.length ? a[F.length] : null, W: F.width ? a[F.width] : null, H: F.height ? a[F.height] : null,
        notes: clean(F.notes && a[F.notes]),
        priority: clean(F.priority && a[F.priority]),
        rawStatus: clean(F.status && a[F.status]),
        lat: f.geometry.y, lng: f.geometry.x,
        built: false, match: null, dist: null,
      };
      if (C.excludeProjects.includes(sp.project)) continue;
      if (!sp.area) sp.area = 'Unassigned';
      specs.push(sp);
    }
    match(specs, structures);
    return specs;
  }

  // Equirectangular distance in metres (accurate to well under 1% at meadow scale)
  function meters(a, b) {
    const k = Math.PI / 180, R = 6371000;
    const x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) * k / 2);
    const y = (b.lat - a.lat) * k;
    return Math.sqrt(x * x + y * y) * R;
  }

  function match(specs, structures) {
    structures.forEach(s => { s.spec = null; });
    // Greedy nearest-pair matching within each project area
    const byArea = new Map();
    structures.forEach(s => { if (!byArea.has(s.area)) byArea.set(s.area, []); byArea.get(s.area).push(s); });
    const pairs = [];
    specs.forEach(sp => {
      (byArea.get(sp.area) || []).forEach(s => {
        if (DC.matchSameType && s.type !== sp.type) return;
        const d = meters(sp, s);
        if (d <= (DC.matchMeters || 15)) pairs.push([d, sp, s]);
      });
    });
    pairs.sort((a, b) => a[0] - b[0]);
    pairs.forEach(([d, sp, s]) => {
      if (sp.match || s.spec) return;
      sp.match = s; sp.dist = d; s.spec = sp;
    });
    specs.forEach(sp => {
      sp.built = F.status
        ? (DC.builtValues || []).some(v => String(v).toLowerCase() === String(sp.rawStatus || '').toLowerCase())
        : !!sp.match;
    });
  }

  // ---------- Summaries ----------
  function summarize(specs, structures) {
    const done = specs.filter(s => s.built).length;
    const offPlan = structures.filter(s => !s.spec);
    return {
      specified: specs.length, built: done, remaining: specs.length - done,
      pct: specs.length ? Math.round(100 * done / specs.length) : 0,
      offPlan: offPlan.length,
    };
  }

  // Progress per area, used by the sidebar cards and the Build plan view
  function byArea(specs) {
    const m = new Map();
    specs.forEach(sp => {
      if (!m.has(sp.area)) m.set(sp.area, { area: sp.area, project: sp.project, specified: 0, built: 0 });
      const r = m.get(sp.area); r.specified++; if (sp.built) r.built++;
    });
    m.forEach(r => { r.remaining = r.specified - r.built; r.pct = Math.round(100 * r.built / r.specified); });
    return m;
  }

  const bar = (built, total) =>
    '<div class="prog" title="' + built + ' of ' + total + ' built"><i style="width:' + (total ? 100 * built / total : 0) + '%"></i></div>';

  // ---------- Build plan view ----------
  function render(specs, structures, selection) {
    const sum = summarize(specs, structures);
    document.getElementById('plan-scope').textContent = selection;

    const kpi = (n, label, sub, cls) => '<div class="kpi' + (cls ? ' ' + cls : '') + '"><b>' + n + '</b><span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    document.getElementById('plan-kpis').innerHTML =
      kpi(sum.specified.toLocaleString(), 'structures specified', 'in the field-fit design') +
      kpi(sum.built.toLocaleString(), 'built', sum.pct + '% of the design', 'k-built') +
      kpi(sum.remaining.toLocaleString(), 'left to build', '', 'k-todo') +
      kpi(sum.offPlan.toLocaleString(), 'added in the field', 'as-built with no matching spec');

    // Overall progress bar
    document.getElementById('plan-progress').innerHTML = specs.length
      ? '<div class="big-prog"><i style="width:' + sum.pct + '%"></i><span>' + sum.pct + '% built</span></div>'
      : '<p class="muted">No design specs for this selection yet.</p>';

    // Per project area
    const areas = [...byArea(specs).values()].sort((a, b) => b.remaining - a.remaining || a.area.localeCompare(b.area));
    document.getElementById('plan-areas').innerHTML = areas.length ? areas.map(r =>
      '<button class="plan-area" data-area="' + U.esc(r.area) + '">' +
      '<span class="pa-name">' + U.esc(r.area) + '<small>' + U.esc(r.project || '') + '</small></span>' +
      bar(r.built, r.specified) +
      '<span class="pa-num"><b>' + r.built + '</b> / ' + r.specified + ' built' + (r.remaining ? ' · <em>' + r.remaining + ' to go</em>' : ' · <strong>complete</strong>') + '</span></button>'
    ).join('') : '';

    // By structure type
    const types = new Map();
    specs.forEach(sp => {
      if (!types.has(sp.type)) types.set(sp.type, { s: 0, b: 0 });
      const t = types.get(sp.type); t.s++; if (sp.built) t.b++;
    });
    const tRows = [...types].sort((a, b) => b[1].s - a[1].s);
    document.getElementById('plan-types').innerHTML = tRows.length
      ? '<thead><tr><th>Structure type</th><th>Specified</th><th>Built</th><th>To build</th><th></th></tr></thead><tbody>' +
        tRows.map(([t, v]) => '<tr><td><i class="dot" style="background:' + PX.map.colorFor(t) + '"></i>' + U.esc(t) + '</td><td>' + v.s + '</td><td>' + v.b + '</td><td><b>' + (v.s - v.b) + '</b></td><td class="bar-cell">' + bar(v.b, v.s) + '</td></tr>').join('') + '</tbody>'
      : '';

    // Crew list: remaining structures
    const todo = specs.filter(sp => !sp.built).sort((a, b) =>
      (a.area || '').localeCompare(b.area || '') || String(a.priority || '').localeCompare(String(b.priority || '')) || b.lat - a.lat);
    const dims = sp => [sp.L, sp.W, sp.H].some(v => v != null) ? [sp.L, sp.W, sp.H].map(v => v == null ? '–' : v).join(' × ') : '';
    document.getElementById('plan-count').textContent = todo.length.toLocaleString() + ' structure' + (todo.length === 1 ? '' : 's') + ' left to build';
    const SHOW = 300;
    document.getElementById('plan-list').innerHTML = todo.length
      ? '<thead><tr><th>#</th><th>Project area</th><th>Type</th>' + (F.priority ? '<th>Priority</th>' : '') + '<th>Size L×W×H</th><th>Location</th><th>Notes</th></tr></thead><tbody>' +
        todo.slice(0, SHOW).map(sp => '<tr><td>' + sp.oid + '</td><td>' + U.esc(sp.area) + '</td><td><i class="dot ring" style="border-color:' + PX.map.colorFor(sp.type) + '"></i>' + U.esc(sp.type) + '</td>' +
          (F.priority ? '<td>' + U.esc(sp.priority || '') + '</td>' : '') +
          '<td>' + dims(sp) + '</td><td><a href="#" data-zoom="' + sp.oid + '">' + sp.lat.toFixed(5) + ', ' + sp.lng.toFixed(5) + '</a></td><td class="notes">' + U.esc(sp.notes || '') + '</td></tr>').join('') +
        '</tbody>' + (todo.length > SHOW ? '<caption class="muted">Showing the first ' + SHOW + '. Pick a project area to see all, or download the full list.</caption>' : '')
      : '<tbody><tr><td class="muted">Nothing left to build for this selection.</td></tr></tbody>';

    lastTodo = todo; lastName = selection;
    ['plan-csv', 'plan-gpx'].forEach(id => { document.getElementById(id).disabled = !todo.length; });
  }

  // ---------- Crew downloads ----------
  let lastTodo = [], lastName = '';

  function save(text, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const fileBase = () => U.ymd(Date.now()) + '_' + U.slug(lastName || 'All') + '_structures_to_build';

  function downloadCSV() {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Spec_ID', 'Project_Name', 'Area_Name', 'Reach_Name', 'Structure_Type', 'Priority', 'Length', 'Width', 'Height', 'Latitude', 'Longitude', 'Notes'];
    const rows = lastTodo.map(sp => [sp.oid, sp.project, sp.area, sp.reach, sp.type, sp.priority, sp.L, sp.W, sp.H, sp.lat.toFixed(6), sp.lng.toFixed(6), sp.notes].map(q).join(','));
    save([head.join(',')].concat(rows).join('\r\n'), fileBase() + '.csv', 'text/csv');
  }

  // GPX waypoints open in Avenza, Gaia, CalTopo, Garmin and most handheld GPS units
  function downloadGPX() {
    const x = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const wpts = lastTodo.map(sp => {
      const dims = [sp.L, sp.W, sp.H].some(v => v != null) ? ' (' + [sp.L, sp.W, sp.H].map(v => v == null ? '–' : v).join('x') + ')' : '';
      return '  <wpt lat="' + sp.lat.toFixed(7) + '" lon="' + sp.lng.toFixed(7) + '">\n' +
        '    <name>' + x(sp.type + ' ' + sp.oid) + '</name>\n' +
        '    <desc>' + x(sp.area + dims + (sp.notes ? ' — ' + sp.notes : '')) + '</desc>\n' +
        '    <type>' + x(sp.type) + '</type>\n  </wpt>';
    }).join('\n');
    const gpx = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="CA Inland Trout Project Explorer" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <metadata><name>' + x('Structures to build: ' + lastName) + '</name></metadata>\n' + wpts + '\n</gpx>\n';
    save(gpx, fileBase() + '.gpx', 'application/gpx+xml');
  }

  function init(handlers) {
    document.getElementById('plan-csv').onclick = downloadCSV;
    document.getElementById('plan-gpx').onclick = downloadGPX;
    document.getElementById('plan-areas').addEventListener('click', e => {
      const b = e.target.closest('[data-area]'); if (b) handlers.onArea(b.dataset.area);
    });
    document.getElementById('plan-list').addEventListener('click', e => {
      const a = e.target.closest('[data-zoom]'); if (a) { e.preventDefault(); handlers.onZoom(+a.dataset.zoom); }
    });
  }

  PX.design = { enabled, load, match, summarize, byArea, render, init, bar };
})();
