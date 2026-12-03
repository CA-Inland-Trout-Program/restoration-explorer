/* Photos: gallery grid, lightbox viewer, single + zip downloads, drag-to-desktop. */
(function () {
  const C = PX.config;
  const U = PX.util;
  const PAGE = 60;

  let gridList = [], shown = 0, observer;

  // ---------- Downloads ----------
  async function fetchBlob(url) {
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.blob();
  }

  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function downloadOne(p, btn) {
    const label = btn && btn.textContent;
    try {
      if (btn) { btn.disabled = true; btn.textContent = 'Downloading…'; }
      saveBlob(await fetchBlob(p.url), U.photoFileName(p));
    } catch (e) {
      window.open(p.url, '_blank', 'noopener');   // fallback: open original
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  async function downloadZip(list, zipName, statusEl, btn) {
    if (!window.JSZip) { statusEl.textContent = 'Zip library failed to load.'; return; }
    btn.disabled = true;
    const zip = new JSZip();
    let done = 0, failed = 0;
    const queue = list.slice();
    async function worker() {
      while (queue.length) {
        const p = queue.shift();
        try { zip.file(U.photoFileName(p), await fetchBlob(p.url)); } catch (e) { failed++; }
        done++;
        statusEl.textContent = 'Fetching photos ' + done + ' / ' + list.length + '…';
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    statusEl.textContent = 'Building zip…';
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    saveBlob(blob, zipName);
    statusEl.textContent = 'Downloaded ' + (done - failed) + ' photos' + (failed ? ' (' + failed + ' failed)' : '') + '.';
    btn.disabled = false;
  }

  // Drag a photo out of the browser: Chrome/Edge save the full-res original with our file name.
  function attachDrag(img, p) {
    img.draggable = true;
    img.addEventListener('dragstart', e => {
      try { e.dataTransfer.setData('DownloadURL', 'image/jpeg:' + U.photoFileName(p) + ':' + p.url); } catch (_) {}
      e.dataTransfer.setData('text/uri-list', p.url);
      e.dataTransfer.setData('text/plain', p.url);
    });
  }

  // ---------- Grid ----------
  function tile(p) {
    const fig = document.createElement('figure');
    fig.className = 'tile';
    fig.innerHTML =
      '<img loading="lazy" decoding="async" alt="' + U.esc(p.s.type + ' at ' + p.s.area) + '" src="' + U.sized(p.url, 480) + '" srcset="' + U.sized(p.url, 480) + ' 1x, ' + U.sized(p.url, 960) + ' 2x">' +
      '<figcaption><b>' + U.esc(p.s.area) + '</b><span>' + U.esc(p.s.type) + ' · ' + U.fmtDate(p.date, p.s.year) + '</span>' +
      '</figcaption>' + (p.kind !== 'As-built' ? '<em class="tile-tag">Monitoring visit</em>' : '') +
      '<button class="tile-dl" title="Download original" aria-label="Download original">⤓</button>';
    const img = fig.querySelector('img');
    attachDrag(img, p);
    img.addEventListener('click', () => openLightbox(gridList, gridList.indexOf(p)));
    fig.querySelector('.tile-dl').addEventListener('click', e => { e.stopPropagation(); downloadOne(p, null); });
    return fig;
  }

  function renderMore() {
    const grid = document.getElementById('photo-grid');
    const frag = document.createDocumentFragment();
    gridList.slice(shown, shown + PAGE).forEach(p => frag.appendChild(tile(p)));
    grid.appendChild(frag);
    shown = Math.min(shown + PAGE, gridList.length);
    document.getElementById('photo-more').hidden = shown >= gridList.length;
  }

  function renderGrid(list, ctx) {
    gridList = list; shown = 0;
    const grid = document.getElementById('photo-grid');
    grid.innerHTML = '';
    document.getElementById('photo-empty').hidden = list.length > 0;
    const bytes = list.reduce((a, p) => a + (p.size || 0), 0);
    document.getElementById('photo-count').textContent =
      list.length.toLocaleString() + ' photo' + (list.length === 1 ? '' : 's') + (ctx ? ' · ' + ctx : '');

    const zipBtn = document.getElementById('photo-zip');
    const zipNote = document.getElementById('photo-zip-note');
    if (list.length === 0) { zipBtn.disabled = true; zipNote.textContent = ''; }
    else if (list.length > C.zipMaxPhotos) {
      zipBtn.disabled = true;
      zipNote.textContent = 'Pick a project area or year to download as a zip (max ' + C.zipMaxPhotos + ').';
    } else {
      zipBtn.disabled = false;
      zipNote.textContent = '~' + U.fmtMB(bytes);
    }
    zipBtn.textContent = 'Download ' + (list.length <= C.zipMaxPhotos ? list.length + ' ' : 'all ') + 'as .zip';
    renderMore();

    if (!observer) {
      observer = new IntersectionObserver(es => { if (es[0].isIntersecting && shown < gridList.length) renderMore(); }, { rootMargin: '600px' });
      observer.observe(document.getElementById('photo-more'));
    }
  }

  // ---------- Lightbox ----------
  let lbList = [], lbIdx = 0;

  function openLightbox(list, idx) {
    lbList = list; lbIdx = Math.max(0, idx);
    document.getElementById('lightbox').hidden = false;
    document.body.classList.add('no-scroll');
    showLb();
  }

  function closeLightbox() {
    document.getElementById('lightbox').hidden = true;
    document.body.classList.remove('no-scroll');
  }

  function showLb() {
    const p = lbList[lbIdx];
    if (!p) return;
    const img = document.getElementById('lb-img');
    img.classList.add('loading');
    img.onload = () => img.classList.remove('loading');
    img.src = U.sized(p.url, 1800);
    img.alt = p.s.type + ' at ' + p.s.area;
    attachDragOnce(img);
    const s = p.s;
    document.getElementById('lb-title').innerHTML =
      '<i style="background:' + PX.map.colorFor(s.type) + '"></i>' + U.esc(s.type) + (s.key ? ' <span class="badge">Monitoring visits</span>' : '');
    document.getElementById('lb-meta').innerHTML =
      '<div><span>Project area</span>' + U.esc(s.area) + '</div>' +
      '<div><span>Project</span>' + U.esc(s.project || '–') + '</div>' +
      '<div><span>' + (p.kind === 'As-built' ? 'Built' : 'Visited') + '</span>' + U.fmtDate(p.date, s.year) + '</div>' +
      '<div><span>Photo type</span>' + U.esc(p.kind) + '</div>' +
      ([s.L, s.W, s.H].some(v => v != null) ? '<div><span>Size L×W×H</span>' + [s.L, s.W, s.H].map(v => v == null ? '–' : v).join(' × ') + '</div>' : '') +
      '<div><span>Original file</span>' + U.esc(p.origName || '') + ' (' + U.fmtMB(p.size || 0) + ')</div>' +
      (p.comments ? '<p>' + U.esc(p.comments) + '</p>' : '');
    document.getElementById('lb-count').textContent = (lbIdx + 1) + ' / ' + lbList.length;
    document.getElementById('lb-open').href = p.url;

    // Same structure through time
    const tt = document.getElementById('lb-through-time');
    const sib = s.photos;
    if (sib.length > 1) {
      tt.hidden = false;
      tt.querySelector('.tt-strip').innerHTML = sib.map((q, i) =>
        '<button class="tt-thumb' + (q === p ? ' active' : '') + '" data-i="' + i + '" title="' + U.esc(q.kind + ' · ' + U.fmtDate(q.date, s.year)) + '">' +
        '<img loading="lazy" src="' + U.sized(q.url, 240) + '" alt=""><span>' + (q.date ? new Date(q.date).getFullYear() : s.year || '') + '</span></button>').join('');
      tt.querySelectorAll('.tt-thumb').forEach(b => b.onclick = () => {
        const q = sib[+b.dataset.i];
        const i = lbList.indexOf(q);
        if (i >= 0) { lbIdx = i; } else { lbList = sib; lbIdx = +b.dataset.i; }
        showLb();
      });
    } else tt.hidden = true;

    // Preload neighbours
    [lbIdx - 1, lbIdx + 1].forEach(i => { if (lbList[i]) { const im = new Image(); im.src = U.sized(lbList[i].url, 1800); } });
  }

  let dragBound = false;
  function attachDragOnce(img) {
    if (dragBound) return; dragBound = true;
    img.draggable = true;
    img.addEventListener('dragstart', e => {
      const p = lbList[lbIdx];
      try { e.dataTransfer.setData('DownloadURL', 'image/jpeg:' + U.photoFileName(p) + ':' + p.url); } catch (_) {}
      e.dataTransfer.setData('text/uri-list', p.url);
    });
  }

  function step(d) { if (!lbList.length) return; lbIdx = (lbIdx + d + lbList.length) % lbList.length; showLb(); }

  function init() {
    document.getElementById('photo-more').addEventListener('click', renderMore);
    document.getElementById('lb-close').onclick = closeLightbox;
    document.getElementById('lb-prev').onclick = () => step(-1);
    document.getElementById('lb-next').onclick = () => step(1);
    document.getElementById('lb-dl').onclick = e => downloadOne(lbList[lbIdx], e.currentTarget);
    document.getElementById('lightbox').addEventListener('click', e => { if (e.target.id === 'lightbox' || e.target.classList.contains('lb-stage')) closeLightbox(); });
    document.addEventListener('keydown', e => {
      if (document.getElementById('lightbox').hidden) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    });
    // Basic swipe on touch devices
    let x0 = null;
    const stage = document.querySelector('.lb-stage');
    stage.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); x0 = null; });
  }

  PX.photos = { init, renderGrid, openLightbox, downloadOne, downloadZip, attachDrag, getGridList: () => gridList };
})();
