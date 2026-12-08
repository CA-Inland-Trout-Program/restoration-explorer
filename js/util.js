/* Small shared helpers. */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function fmtDate(ms, fallbackYear) {
    if (!ms) return fallbackYear ? esc(fallbackYear) : '–';
    return new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' });
  }

  // YYYYMMDD (Pacific time) for file names, so downloads sort chronologically.
  function ymd(ms) {
    if (!ms) return '00000000';
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
    return p.replace(/-/g, '');
  }

  const slug = s => String(s || 'Unknown').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

  // e.g. 20240910_Brown_BDA_1011_752.jpg
  function photoFileName(p) {
    if (p.fileName) return p.fileName;   // repeat photo points build their own (js/photopoints.js)
    const kind = p.kind === 'As-built' ? slug(p.s.type) : 'Monitoring_Visit_' + slug(p.s.type);
    return ymd(p.date) + '_' + slug(p.s.area) + '_' + kind + '_' + p.s.oid + '_' + p.id.slice(1) + '.jpg';
  }

  const fmtMB = bytes => (bytes / 1048576).toFixed(bytes > 104857600 ? 0 : 1) + ' MB';

  function yearRange(years) {
    const ys = [...years].filter(Boolean).sort();
    if (!ys.length) return '';
    return ys[0] === ys[ys.length - 1] ? ys[0] : ys[0] + '–' + ys[ys.length - 1];
  }

  function countBy(arr, fn) {
    const m = new Map();
    arr.forEach(x => { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); });
    return m;
  }

  // AGOL hosted layers resize image attachments on request (?w=pixels), e.g. a 9 MB photo
  // comes back at ~70 KB with w=400. Use for display; downloads always use the original url.
  const sized = (url, w) => (url ? url + (url.includes('?') ? '&' : '?') + 'w=' + w : '');

  // Some attachments are stored as application/octet-stream; trust the file extension too.
  const isImage = at => /^image\//.test(at.contentType || '') || /\.(jpe?g|png|gif|webp|heic)$/i.test(at.name || '');

  PX.util = { esc, fmtDate, ymd, slug, photoFileName, fmtMB, yearRange, countBy, sized, isImage };
})();
