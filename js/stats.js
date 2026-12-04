/* Build statistics dashboard (Chart.js). Time charts ignore the Year filter so the
 * full build history of the selection is always visible. */
(function () {
  const U = PX.util;
  const charts = {};
  const TOP_TYPES = 7;

  // Sequential blues-to-teal ramp for build years
  function yearColors(years) {
    const stops = ['#c6dbef', '#9ecae1', '#6baed6', '#4292c6', '#2171b5', '#08519c', '#08306b'];
    return years.map((_, i) => stops[Math.round(i * (stops.length - 1) / Math.max(1, years.length - 1))]);
  }

  function kpis(list, photos, miles) {
    const areas = new Set(list.map(s => s.area));
    const years = new Set(list.map(s => s.year).filter(Boolean));
    const projects = new Set(list.map(s => s.project).filter(Boolean));
    const keyN = list.filter(s => s.key).length;
    const el = document.getElementById('kpis');
    const card = (n, label, sub) => '<div class="kpi"><b>' + n + '</b><span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    el.innerHTML =
      card(list.length.toLocaleString(), 'structures built', '') +
      (miles ? PX.treatment.kpiHtml(miles.list, miles.typeFiltered) : '') +
      card(areas.size, 'project areas treated', projects.size + ' project' + (projects.size === 1 ? '' : 's')) +
      card(years.size, 'build seasons', U.yearRange(years)) +
      card(keyN, 'monitored structures', 'revisited and re-photographed') +
      card(photos.length.toLocaleString(), 'field photos', '');
  }

  function draw(id, cfg) {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), cfg);
  }

  const baseOpts = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } },
      tooltip: { mode: 'index', intersect: false } },
  };

  // miles (optional): { list: treatment lines for the selection (year filter applied), all: same ignoring
  // the year filter, typeFiltered }. Treatment lines have no structure type, so the type filter never applies.
  function render(listNoYear, listAll, photos, selection, miles) {
    if (!window.Chart) return;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = '#33414e';

    kpis(listAll, photos, miles);
    PX.treatment.renderTable(miles ? miles.all : [], selection);
    document.getElementById('stats-scope').textContent = selection;

    const years = [...new Set(listNoYear.map(s => s.year).filter(Boolean))].sort();

    // 1) Structures built per season, stacked by type
    const typeCounts = [...U.countBy(listNoYear, s => s.type)].sort((a, b) => b[1] - a[1]);
    const topTypes = typeCounts.slice(0, TOP_TYPES).map(x => x[0]);
    const typeKey = t => topTypes.includes(t) ? t : 'Other types';
    const typeSeries = [...topTypes, ...(typeCounts.length > TOP_TYPES ? ['Other types'] : [])];
    draw('chart-year', {
      type: 'bar',
      data: {
        labels: years,
        datasets: typeSeries.map(t => ({
          label: t,
          backgroundColor: t === 'Other types' ? '#c3cad3' : PX.map.colorFor(t),
          data: years.map(y => listNoYear.filter(s => s.year === y && typeKey(s.type) === t).length),
        })),
      },
      options: Object.assign({}, baseOpts, { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, title: { display: true, text: 'Structures built' } } } }),
    });

    // 2) Cumulative structures over time
    let run = 0;
    const cum = years.map(y => (run += listNoYear.filter(s => s.year === y).length));
    draw('chart-cum', {
      type: 'line',
      data: { labels: years, datasets: [{ label: 'Cumulative structures', data: cum, borderColor: '#0c2d48', backgroundColor: 'rgba(42,127,142,.18)', fill: true, tension: 0.25, pointRadius: 4 }] },
      options: Object.assign({}, baseOpts, { plugins: Object.assign({}, baseOpts.plugins, { legend: { display: false } }), scales: { y: { beginAtZero: true, title: { display: true, text: 'Total structures' } }, x: { grid: { display: false } } } }),
    });

    // 3) Each project area: structures by build season (horizontal stacked)
    const areaTotals = [...U.countBy(listNoYear, s => s.area)].sort((a, b) => b[1] - a[1]);
    const areaNames = areaTotals.map(a => a[0]);
    const yc = yearColors(years);
    const wrap = document.getElementById('chart-areas-wrap');
    wrap.style.height = Math.max(220, 26 * areaNames.length + 80) + 'px';
    draw('chart-areas', {
      type: 'bar',
      data: { labels: areaNames, datasets: years.map((y, i) => ({ label: y, backgroundColor: yc[i], data: areaNames.map(a => listNoYear.filter(s => s.area === a && s.year === y).length) })) },
      options: Object.assign({}, baseOpts, { indexAxis: 'y', scales: { x: { stacked: true, title: { display: true, text: 'Structures built' } }, y: { stacked: true, grid: { display: false }, ticks: { autoSkip: false } } } }),
    });

    // 4) Area × season table
    const tbl = document.getElementById('stats-table');
    const head = '<tr><th>Project area</th><th>Project</th>' + years.map(y => '<th>' + y + '</th>').join('') + '<th>Total</th></tr>';
    const projOf = new Map(listNoYear.map(s => [s.area, s.project]));
    const rows = areaNames.map(a => {
      const cells = years.map(y => { const n = listNoYear.filter(s => s.area === a && s.year === y).length; return '<td' + (n ? '' : ' class="zero"') + '>' + (n || '·') + '</td>'; }).join('');
      const tot = listNoYear.filter(s => s.area === a).length;
      return '<tr><td><a href="#" data-area="' + U.esc(a) + '">' + U.esc(a) + '</a></td><td>' + U.esc(projOf.get(a) || '') + '</td>' + cells + '<td><b>' + tot + '</b></td></tr>';
    }).join('');
    const foot = '<tr class="total"><td>Total</td><td></td>' + years.map(y => '<td>' + listNoYear.filter(s => s.year === y).length + '</td>').join('') + '<td>' + listNoYear.length + '</td></tr>';
    tbl.innerHTML = '<thead>' + head + '</thead><tbody>' + rows + foot + '</tbody>';
  }

  function resize() { Object.values(charts).forEach(c => c.resize()); }

  PX.stats = { render, resize };
})();
