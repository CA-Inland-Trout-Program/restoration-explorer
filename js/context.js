/* Project area context: watershed (USGS WBD) and native fish (CDFW PISCES) for each project area.
 * Source: a static table in data/ (see data/README.md), joined to Project Areas by OBJECTID,
 * falling back to Area_Name. Optional: if the table is missing, the site works without it.
 */
(function () {
  const C = PX.config;
  const U = PX.util;
  const byArea = new Map();

  // Small RFC 4180 CSV parser (quoted fields, embedded commas/quotes)
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(f); f = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = [];
      } else f += ch;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    const head = rows.shift() || [];
    return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
  }

  const CODE = '(?:FP \\(S[TE]\\)|F[TE]|S[TE]|FSSC|FP|Special Animals List)';
  const CODES_RE = new RegExp('^(.*) \\((' + CODE + '(?:, ' + CODE + ')*)\\)$');
  const list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);

  async function load(areas) {
    const cfg = C.context;
    if (!cfg || !cfg.url) return 0;
    const res = await fetch(cfg.url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + cfg.url);
    const rows = parseCSV(await res.text());
    const byOid = new Map(rows.map(r => [String(r.OBJECTID), r]));
    const byName = new Map(rows.map(r => [r.Area_Name, r]));
    const oidField = C.fields.projectAreas[0];
    areas.forEach(f => {
      const p = f.properties;
      const r = byOid.get(String(p[oidField])) || byName.get(p.Area_Name);
      if (!r) return;
      const names = list(r.HUC12_Name), codes = list(r.HUC12), pct = list(r.HUC12_Pct_Of_Area);
      byArea.set(p.Area_Name, {
        watershed: r.HUC8_Name, watershedCode: r.HUC8,
        subwatersheds: names.map((n, i) => ({ name: n, code: codes[i], pct: pct[i] ? +pct[i] : null })),
        salmonids: list(r.Native_Salmonids),
        otherFish: list(r.Other_Special_Status_Fish),
        listings: (r.Listing_Status || '').split(';').map(s => s.trim()).filter(Boolean).map(s => {
          // Codes are the final "(...)" group; names can contain brackets too, e.g. "Northern (Pit) Roach (FSSC)"
          const m = s.match(CODES_RE); return m ? { name: m[1], codes: m[2] } : { name: s, codes: '' };
        }),
        nativeCount: +r.All_Native_Fish_Count || 0,
        note: r.Fish_Data_Note || '',
        expert: [],
      });
    });
    // Native trout confirmed by TU staff where PISCES is too coarse (alsoAreas in js/species_data.js)
    (PX.speciesData || []).forEach(sp => (sp.alsoAreas || []).forEach(area => {
      const c = byArea.get(area);
      if (c && !c.salmonids.some(n => n.toLowerCase() === sp.name.toLowerCase())) { c.salmonids.push(sp.name); c.expert.push(sp.name); }
    }));
    return byArea.size;
  }

  const get = area => byArea.get(area) || null;

  // Sidebar card: subwatershed + salmonid association
  function cardHtml(area) {
    const c = get(area); if (!c) return '';
    const sw = c.subwatersheds[0];
    return '<span class="ac-ctx">' +
      (sw ? '<span class="ac-ws" title="Subwatershed (HUC12 ' + U.esc(sw.code) + ')">' + U.esc(sw.name) + '</span>' : '') +
      (c.salmonids.length ? '<span class="ac-fish">' + c.salmonids.map(n => '<i class="fish-pill">' + U.esc(n) + '</i>').join('') + '</span>' : '') +
      '</span>';
  }

  // Listing codes as used in CDFW PISCES
  const CODE_TITLES = {
    FT: 'Federally threatened', FE: 'Federally endangered', ST: 'California threatened', SE: 'California endangered',
    FP: 'California fully protected', FSSC: 'CDFW Fish Species of Special Concern', 'Special Animals List': 'CDFW Special Animals List',
  };
  function codeBadges(codes) {
    return codes.replace(/\(|\)/g, ',').split(',').map(s => s.trim()).filter(Boolean).map(code => {
      const fed = /^F[TE]$/.test(code), state = /^(S[TE]|FP)$/.test(code);
      return '<abbr class="code' + (fed ? ' fed' : state ? ' state' : '') + '" title="' + U.esc(CODE_TITLES[code] || code) + '">' + U.esc(code === 'Special Animals List' ? 'SAL' : code) + '</abbr>';
    }).join('');
  }

  // Area detail panel: "Project Area Attributes" box, as coloured pills
  function detailHtml(area) {
    const c = get(area); if (!c) return '';
    const multi = c.subwatersheds.length > 1;
    const statusOf = new Map(c.listings.map(l => [l.name, l.codes]));
    const group = (label, pills) => pills ? '<div class="pg"><span class="pg-label">' + label + '</span><div class="pills">' + pills + '</div></div>' : '';
    // Native trout with a species account (js/species_data.js) open its report in the Native trout tab
    const fishPills = (names, cls) => names.map(n => {
      const id = PX.species && PX.species.idFor(n);
      const inner = U.esc(n) + (statusOf.get(n) ? codeBadges(statusOf.get(n)) : '');
      return id ? '<button type="button" class="pill ' + cls + ' fish-link" data-fish="' + U.esc(id) + '" title="About the ' + U.esc(n) + '">' + inner + ' <span aria-hidden="true">›</span></button>'
        : '<span class="pill ' + cls + '">' + inner + '</span>';
    }).join('');
    return '<div class="sum-box b-attrs">' +
      '<div class="sb-head"><h3>Project Area Attributes</h3><small>Watershed and native fish</small></div>' +
      group('Watershed', '<span class="pill p-ws" title="HUC8 ' + U.esc(c.watershedCode) + '">' + U.esc(c.watershed) + '</span>') +
      group(multi ? 'Subwatersheds' : 'Subwatershed', c.subwatersheds.map(sw =>
        '<span class="pill p-sws" title="HUC12 ' + U.esc(sw.code) + '">' + U.esc(sw.name) + (multi && sw.pct != null ? ' <small>' + sw.pct + '%</small>' : '') + '</span>').join('')) +
      group('Native salmonids', c.salmonids.length ? fishPills(c.salmonids, 'p-fish') : '<span class="pill p-soft">None mapped</span>') +
      group('Other fish of concern', c.otherFish.length ? fishPills(c.otherFish, 'p-fish-soft') : '') +
      (c.note && !c.expert.length ? '<p class="ctx-note">' + U.esc(c.note) + '.</p>' : '') +
      (c.expert.length ? '<p class="ctx-note">' + U.esc(c.expert.join(', ')) + ': confirmed by Trout Unlimited staff (not mapped by PISCES here).</p>' : '') +
      '<p class="ctx-src">Native fish ranges: CDFW PISCES, mapped by subwatershed (HUC12). Watersheds: USGS WBD. ' +
      '<abbr class="code fed" title="Federal listing">FT/FE</abbr> federal, <abbr class="code state" title="California listing">ST/SE/FP</abbr> state, ' +
      '<abbr class="code" title="CDFW Fish Species of Special Concern">FSSC</abbr> CDFW species of special concern.</p>' +
      '</div>';
  }

  PX.context = { load, get, cardHtml, detailHtml, parseCSV };
})();
