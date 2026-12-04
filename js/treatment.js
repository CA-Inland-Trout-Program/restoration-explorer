/* LTPBR treatment distance: linear miles of channel newly treated with LTPBR structures each season.
 *
 * Source: CAIT_Structure_Treatment_Distance_Public_view (config.treatment). Each line is NEW channel
 * treated in its Year_First_Implemented; maintenance and rebuilds of already-treated channel are not in
 * the layer, so miles add up across years without double counting.
 *
 * Length comes from Length_Miles (true ground length). Never use Shape__Length: it is measured in
 * Web Mercator and reads ~25% long at California latitudes.
 *
 * Builds the "miles of LTPBR treatment" KPI, the area × season miles table (+ CSV) in Build stats,
 * and the miles pill in a project area's LTPBR Implementation box.
 */
(function () {
  const C = PX.config;
  const U = PX.util;
  const TC = C.treatment || {};
  const F = TC.fields || {};
  const KM_TO_MI = 0.621371;

  const enabled = () => !!TC.url;
  const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
  const num = v => (v == null || v === '' || isNaN(+v) ? null : +v);

  // ---------- Load ----------
  async function load() {
    if (!enabled()) return null;
    const outFields = await PX.data.fieldsFor(TC.url, Object.values(F));
    const feats = await PX.data.queryAll(TC.url, {
      outFields: outFields.join(','), returnGeometry: false, orderByFields: outFields[0] || 'OBJECTID',
    });
    const out = [];
    let noLength = 0;
    for (const f of feats) {
      const lc = {};
      Object.keys(f.attributes).forEach(k => { lc[k.toLowerCase()] = f.attributes[k]; });
      const g = k => (F[k] ? lc[F[k].toLowerCase()] : null);
      const project = clean(g('project'));
      if (C.excludeProjects.includes(project)) continue;
      let miles = num(g('miles'));
      if (miles == null && num(g('km')) != null) miles = num(g('km')) * KM_TO_MI;
      if (miles == null || miles <= 0) { noLength++; continue; }
      out.push({ oid: g('oid'), project, area: clean(g('area')) || 'Unassigned', year: clean(g('year')), miles });
    }
    if (noLength) console.warn('[PX] treatment distance: ' + noLength + ' line(s) have no Length_Miles and were skipped (QAQC: calculate the length in AGOL).');
    return out;
  }

  // ---------- Helpers ----------
  const sum = list => list.reduce((t, r) => t + r.miles, 0);
  // KPIs: one decimal (two under a mile); tables: two decimals (the layer stores lengths to 0.01 mi)
  const fmt = mi => mi.toLocaleString('en-US', { minimumFractionDigits: mi < 1 ? 2 : 1, maximumFractionDigits: mi < 1 ? 2 : 1 });
  const fmt2 = mi => mi.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // KPI card html (the caller passes the year-filtered and type-ignoring list)
  function kpiHtml(list, typeFiltered) {
    const years = U.yearRange(new Set(list.map(r => r.year)));
    const sub = 'new channel treated' + (years ? ', ' + years : '') + (typeFiltered ? ' (all structure types)' : '');
    return '<div class="kpi k-miles"><b>' + fmt(sum(list)) + '</b><span>miles of LTPBR treatment</span><small>' + U.esc(sub) + '</small></div>';
  }

  // ---------- Area × season miles table ----------
  let last = { list: [], label: '' };

  function renderTable(list, label) {
    last = { list, label };
    const card = document.getElementById('miles-card');
    if (!card) return;
    card.hidden = !enabled();
    if (!enabled()) return;
    const tbl = document.getElementById('miles-table');
    document.getElementById('miles-csv').disabled = !list.length;
    if (!list.length) { tbl.innerHTML = '<tbody><tr><td class="muted">No LTPBR treatment lines mapped for this selection yet.</td></tr></tbody>'; return; }

    const years = [...new Set(list.map(r => r.year).filter(Boolean))].sort();
    const hasNoYear = list.some(r => !r.year);
    const cols = years.concat(hasNoYear ? [null] : []);
    const areas = [...new Set(list.map(r => r.area))]
      .map(a => [a, sum(list.filter(r => r.area === a))]).sort((x, y) => y[1] - x[1]).map(x => x[0]);
    const projOf = new Map(list.map(r => [r.area, r.project]));
    const cell = rs => { const m = sum(rs); return '<td' + (m ? '' : ' class="zero"') + '>' + (m ? fmt2(m) : '·') + '</td>'; };

    const head = '<tr><th>Project area</th><th>Project</th>' + cols.map(y => '<th>' + (y || 'Year not set') + '</th>').join('') + '<th>Total miles</th></tr>';
    const rows = areas.map(a => {
      const ra = list.filter(r => r.area === a);
      return '<tr><td><a href="#" data-area="' + U.esc(a) + '">' + U.esc(a) + '</a></td><td>' + U.esc(projOf.get(a) || '') + '</td>' +
        cols.map(y => cell(ra.filter(r => r.year === y))).join('') + '<td><b>' + fmt2(sum(ra)) + '</b></td></tr>';
    }).join('');
    const foot = '<tr class="total"><td>Total</td><td></td>' + cols.map(y => '<td>' + fmt2(sum(list.filter(r => r.year === y))) + '</td>').join('') +
      '<td>' + fmt2(sum(list)) + '</td></tr>';
    tbl.innerHTML = '<thead>' + head + '</thead><tbody>' + rows + foot + '</tbody>';
  }

  // CSV of the table as shown (one row per project area, one column per season, plus totals)
  function downloadCSV() {
    const list = last.list;
    if (!list.length) return;
    const years = [...new Set(list.map(r => r.year || 'Year not set'))].sort();
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const areas = [...new Set(list.map(r => r.area))].sort();
    const projOf = new Map(list.map(r => [r.area, r.project]));
    const yr = r => r.year || 'Year not set';
    const lines = [['Project_Name', 'Area_Name'].concat(years.map(y => 'Miles_' + y.replace(/\s+/g, '_')), ['Total_Miles']).join(',')];
    areas.forEach(a => {
      const ra = list.filter(r => r.area === a);
      lines.push([q(projOf.get(a)), q(a)].concat(years.map(y => sum(ra.filter(r => yr(r) === y)).toFixed(2)), [sum(ra).toFixed(2)]).join(','));
    });
    lines.push([q('Total'), q('')].concat(years.map(y => sum(list.filter(r => yr(r) === y)).toFixed(2)), [sum(list).toFixed(2)]).join(','));
    const scope = last.label && last.label !== 'All projects' ? '_' + U.slug(last.label) : '';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' }));
    a.download = 'CAIT_LTPBR_Treatment_Miles' + scope + '_' + U.ymd(Date.now()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function init() {
    const b = document.getElementById('miles-csv');
    if (b) b.onclick = downloadCSV;
  }

  PX.treatment = { enabled, load, sum, fmt, fmt2, kpiHtml, renderTable, init };
})();
