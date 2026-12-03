/* Design layer: Field Fit Structure Specs (planned work: new structures, rebuilds, maintenance).
 *
 * Status comes straight from the spec layer (config.design.fields.status): crews set a spec to
 * "Completed" and map a new as-built record, so specs are never matched to as-builts here.
 * Only "Needs Construction" and "Completed" specs are shown; other values never reach the page.
 *
 * Builds the "Needs construction" section of the Build stats view, and the crew downloads (CSV, GPX).
 * The map markers live in map.js (setSpecs).
 */
(function () {
  const C = PX.config;
  const U = PX.util;
  const DC = C.design || {};
  const F = DC.fields || {};
  const COLORS = DC.specTypeColors || {};
  const TYPE_ORDER = Object.keys(COLORS).filter(k => k !== 'default');
  const charts = {};

  const enabled = () => !!DC.url;
  const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
  const norm = v => String(v == null ? '' : v).trim().toLowerCase();
  const colorFor = t => COLORS[t] || COLORS.default || '#9aa5b1';
  const num = v => (v == null || v === '' || isNaN(+v) ? null : +v);

  // ---------- Load ----------
  async function load() {
    if (!enabled()) return null;
    const outFields = await PX.data.fieldsFor(DC.url, Object.values(F));
    const feats = await PX.data.queryAll(DC.url, {
      outFields: outFields.join(','), returnGeometry: true, orderByFields: outFields[0] || 'OBJECTID',
    });
    const TODO = norm(DC.todoValue), DONE = norm(DC.doneValue);

    const specs = [];
    for (const f of feats) {
      if (!f.geometry) continue;
      // Case-insensitive field access (AGOL field-name case can change during QAQC)
      const lc = {};
      Object.keys(f.attributes).forEach(k => { lc[k.toLowerCase()] = f.attributes[k]; });
      const g = k => (F[k] ? lc[F[k].toLowerCase()] : null);

      const st = norm(g('status'));
      const status = st === TODO ? 'todo' : st === DONE ? 'done' : null;
      if (!status) continue;
      const n = num(g('count'));
      const sp = {
        oid: g('oid'),
        project: clean(g('project')),
        area: clean(g('area')),
        reach: clean(g('reach')),
        specType: clean(g('specType')) || 'Other',
        structureType: clean(g('structureType')),
        n: n && n > 0 ? Math.round(n) : 1,
        posts: num(g('posts')),
        notes: clean(g('notes')),
        completionNotes: clean(g('completionNotes')),
        dateSpecified: g('dateSpecified') || null,
        dateCompleted: g('dateCompleted') || null,
        status,
        lat: f.geometry.y, lng: f.geometry.x,
      };
      if (C.excludeProjects.includes(sp.project)) continue;
      if (!sp.area) sp.area = 'Unassigned';
      specs.push(sp);
    }
    return specs;
  }

  // ---------- Summaries ----------
  const sumOf = (list, k) => list.reduce((t, s) => t + (s[k] || 0), 0);

  function summarize(specs) {
    const todo = specs.filter(s => s.status === 'todo');
    const done = specs.filter(s => s.status === 'done');
    return {
      todo: todo.length, done: done.length,
      structures: sumOf(todo, 'n'), posts: sumOf(todo, 'posts'),
      areas: new Set(todo.map(s => s.area)).size,
      projects: new Set(todo.map(s => s.project).filter(Boolean)).size,
    };
  }

  // Spec types present in a list, in config order, then any others by size
  function typesIn(list) {
    const counts = U.countBy(list, s => s.specType);
    const known = TYPE_ORDER.filter(t => counts.has(t));
    const extra = [...counts.keys()].filter(t => !TYPE_ORDER.includes(t)).sort((a, b) => counts.get(b) - counts.get(a));
    return known.concat(extra);
  }

  // ---------- Build stats: "Needs construction" section ----------
  function draw(id, cfg) {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), cfg);
  }
  const baseOpts = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } } },
  };

  function renderStats(specs, selection) {
    const box = document.getElementById('needs');
    if (!box) return;
    box.hidden = false;
    const todo = specs.filter(s => s.status === 'todo');
    const sum = summarize(specs);
    document.getElementById('plan-scope').textContent = selection;

    const kpi = (n, label, sub, cls) => '<div class="kpi' + (cls ? ' ' + cls : '') + '"><b>' + n + '</b><span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    document.getElementById('plan-kpis').innerHTML =
      kpi(sum.todo.toLocaleString(), 'specs need construction', sum.structures.toLocaleString() + ' structure' + (sum.structures === 1 ? '' : 's') + ' of work', 'k-todo') +
      kpi(sum.areas, 'project areas with work to do', sum.projects ? sum.projects + ' project' + (sum.projects === 1 ? '' : 's') : '') +
      (sum.posts ? kpi(sum.posts.toLocaleString(), 'posts estimated', 'for the remaining work') : '') +
      kpi(sum.done.toLocaleString(), 'specs completed', 'built and mapped as as-builts', 'k-built');

    const empty = !todo.length;
    box.querySelector('.chart-grid').hidden = empty;
    document.getElementById('plan-empty').hidden = !empty;
    ['plan-csv', 'plan-gpx'].forEach(id => { document.getElementById(id).disabled = empty; });
    lastTodo = todo; lastName = selection;
    if (empty || !window.Chart) return;

    const types = typesIn(todo);

    // 1) What the remaining work is made of: specs by Spec_Type (structures in the tooltip)
    draw('chart-spec-type', {
      type: 'bar',
      data: {
        labels: types,
        datasets: [{ label: 'Specs', backgroundColor: types.map(colorFor), data: types.map(t => todo.filter(s => s.specType === t).length) }],
      },
      options: Object.assign({}, baseOpts, {
        indexAxis: 'y',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { afterLabel: c => sumOf(todo.filter(s => s.specType === types[c.dataIndex]), 'n') + ' structures' } },
        },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Specs needing construction' } }, y: { grid: { display: false } } },
      }),
    });

    // 2) Each project area, stacked by Spec_Type
    const areaNames = [...U.countBy(todo, s => s.area)].sort((a, b) => b[1] - a[1]).map(a => a[0]);
    document.getElementById('chart-spec-areas-wrap').style.height = Math.max(220, 26 * areaNames.length + 80) + 'px';
    draw('chart-spec-areas', {
      type: 'bar',
      data: {
        labels: areaNames,
        datasets: types.map(t => ({ label: t, backgroundColor: colorFor(t), data: areaNames.map(a => todo.filter(s => s.area === a && s.specType === t).length) })),
      },
      options: Object.assign({}, baseOpts, {
        indexAxis: 'y',
        plugins: Object.assign({}, baseOpts.plugins, { tooltip: { mode: 'index', intersect: false } }),
        scales: { x: { stacked: true, ticks: { precision: 0 }, title: { display: true, text: 'Specs needing construction' } }, y: { stacked: true, grid: { display: false }, ticks: { autoSkip: false } } },
      }),
    });

    // 3) Area × Spec_Type table
    const projOf = new Map(todo.map(s => [s.area, s.project]));
    const cell = n => '<td' + (n ? '' : ' class="zero"') + '>' + (n || '·') + '</td>';
    const head = '<tr><th>Project area</th><th>Project</th>' + types.map(t => '<th><i class="dot" style="background:' + colorFor(t) + '"></i>' + U.esc(t) + '</th>').join('') +
      '<th>Specs</th><th>Structures</th>' + (sum.posts ? '<th>Est. posts</th>' : '') + '</tr>';
    const rows = areaNames.map(a => {
      const l = todo.filter(s => s.area === a);
      return '<tr><td><a href="#" data-area="' + U.esc(a) + '">' + U.esc(a) + '</a></td><td>' + U.esc(projOf.get(a) || '') + '</td>' +
        types.map(t => cell(l.filter(s => s.specType === t).length)).join('') +
        '<td><b>' + l.length + '</b></td><td>' + sumOf(l, 'n') + '</td>' + (sum.posts ? '<td>' + (sumOf(l, 'posts') || '·') + '</td>' : '') + '</tr>';
    }).join('');
    const foot = '<tr class="total"><td>Total</td><td></td>' + types.map(t => '<td>' + todo.filter(s => s.specType === t).length + '</td>').join('') +
      '<td>' + todo.length + '</td><td>' + sum.structures + '</td>' + (sum.posts ? '<td>' + sum.posts + '</td>' : '') + '</tr>';
    document.getElementById('spec-table').innerHTML = '<thead>' + head + '</thead><tbody>' + rows + foot + '</tbody>';

    // 4) Crew list
    const list = todo.slice().sort((a, b) =>
      (a.area || '').localeCompare(b.area || '') || TYPE_ORDER.indexOf(a.specType) - TYPE_ORDER.indexOf(b.specType) || b.lat - a.lat);
    document.getElementById('plan-count').textContent = list.length.toLocaleString() + ' spec' + (list.length === 1 ? '' : 's') + ' needing construction';
    const SHOW = 300;
    document.getElementById('plan-list').innerHTML =
      '<thead><tr><th>#</th><th>Project area</th><th>Specification</th><th>Structure type</th><th>Structures</th>' + (sum.posts ? '<th>Est. posts</th>' : '') +
      '<th>Specified</th><th>Location</th><th>Description</th></tr></thead><tbody>' +
      list.slice(0, SHOW).map(sp => '<tr><td>' + sp.oid + '</td><td>' + U.esc(sp.area) + '</td>' +
        '<td><i class="dot ring" style="border-color:' + colorFor(sp.specType) + '"></i>' + U.esc(sp.specType) + '</td>' +
        '<td>' + U.esc(sp.structureType || '') + '</td><td>' + sp.n + '</td>' + (sum.posts ? '<td>' + (sp.posts == null ? '' : sp.posts) + '</td>' : '') +
        '<td>' + (sp.dateSpecified ? U.fmtDate(sp.dateSpecified) : '') + '</td>' +
        '<td><a href="#" data-zoom="' + sp.oid + '">' + sp.lat.toFixed(5) + ', ' + sp.lng.toFixed(5) + '</a></td>' +
        '<td class="notes">' + U.esc(sp.notes || '') + '</td></tr>').join('') +
      '</tbody>' + (list.length > SHOW ? '<caption class="muted">Showing the first ' + SHOW + '. Pick a project area to see all, or download the full list.</caption>' : '');
  }

  function hide() { const box = document.getElementById('needs'); if (box) box.hidden = true; }
  function resize() { Object.values(charts).forEach(c => c.resize()); }

  // ---------- Crew downloads ----------
  let lastTodo = [], lastName = '';

  function save(text, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const fileBase = () => U.ymd(Date.now()) + '_' + U.slug(lastName || 'All') + '_specs_needing_construction';

  function downloadCSV() {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Spec_ID', 'Project_Name', 'Area_Name', 'Reach_Name', 'Spec_Type', 'Structure_Types', 'Number_Structures', 'Estimated_Posts', 'Date_Specified', 'Latitude', 'Longitude', 'Spec_Description'];
    const rows = lastTodo.map(sp => [sp.oid, sp.project, sp.area, sp.reach, sp.specType, sp.structureType, sp.n, sp.posts,
      sp.dateSpecified ? U.ymd(sp.dateSpecified) : '', sp.lat.toFixed(6), sp.lng.toFixed(6), sp.notes].map(q).join(','));
    save([head.join(',')].concat(rows).join('\r\n'), fileBase() + '.csv', 'text/csv');
  }

  // GPX waypoints open in Avenza, Gaia, CalTopo, Garmin and most handheld GPS units
  function downloadGPX() {
    const x = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const wpts = lastTodo.map(sp =>
      '  <wpt lat="' + sp.lat.toFixed(7) + '" lon="' + sp.lng.toFixed(7) + '">\n' +
      '    <name>' + x(sp.specType + ' ' + sp.oid) + '</name>\n' +
      '    <desc>' + x(sp.area + (sp.structureType ? ' · ' + sp.structureType : '') + ' · ' + sp.n + ' structure' + (sp.n === 1 ? '' : 's') + (sp.notes ? ' — ' + sp.notes : '')) + '</desc>\n' +
      '    <type>' + x(sp.specType) + '</type>\n  </wpt>').join('\n');
    const gpx = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="CA Inland Trout Project Explorer" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <metadata><name>' + x('Specs needing construction: ' + lastName) + '</name></metadata>\n' + wpts + '\n</gpx>\n';
    save(gpx, fileBase() + '.gpx', 'application/gpx+xml');
  }

  function init(handlers) {
    document.getElementById('plan-csv').onclick = downloadCSV;
    document.getElementById('plan-gpx').onclick = downloadGPX;
    document.getElementById('spec-table').addEventListener('click', e => {
      const a = e.target.closest('a[data-area]'); if (a) { e.preventDefault(); handlers.onArea(a.dataset.area); }
    });
    document.getElementById('plan-list').addEventListener('click', e => {
      const a = e.target.closest('[data-zoom]'); if (a) { e.preventDefault(); handlers.onZoom(+a.dataset.zoom); }
    });
  }

  PX.design = { enabled, load, summarize, renderStats, hide, resize, init, colorFor, typesIn };
})();
