/* Map: Leaflet + markercluster.
 * Zoomed out: one marker per project area (clustered). Zoomed in: soft-edged project area polygons
 * (approximate extents) and individual as-built structure points. Thresholds live in config.mapZoom. */
(function () {
  const C = PX.config;
  const U = PX.util;
  let map, areaLayer, areaMarkers, structLayer, specTodo, specDone, layersCtl, handlers = {};
  const areaMarkerByName = new Map();
  const specMarkers = new Map();

  const colorFor = t => C.typeColors[t] || C.typeColors.default;

  function init(h) {
    handlers = h;
    map = L.map('map', { zoomControl: false, worldCopyJump: true })
      .setView(C.initialView.center, C.initialView.zoom);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ imperial: true, metric: true, position: 'bottomright' }).addTo(map);

    const bases = {};
    C.basemaps.forEach((b, i) => {
      const opts = { attribution: b.attribution, maxZoom: b.maxZoom || 19, maxNativeZoom: b.maxNativeZoom };
      const base = L.tileLayer(b.url, opts);
      const l = b.labels ? L.layerGroup([base, L.tileLayer(b.labels, { maxZoom: opts.maxZoom, maxNativeZoom: 19 })]) : base;
      bases[b.name] = l;
      if (i === 0) l.addTo(map);
    });

    // Panes are shown/hidden by zoom (see applyZoom) so each layer appears at the right scale
    map.createPane('areas'); map.getPane('areas').style.zIndex = 410;
    map.createPane('structs'); map.getPane('structs').style.zIndex = 450;
    map.createPane('areaPins'); map.getPane('areaPins').style.zIndex = 640;

    // Project area polygons: soft, blurred outline = approximate extent (SVG filter #px-soft in index.html)
    areaLayer = L.geoJSON(null, {
      renderer: L.svg({ pane: 'areas', padding: 0.5 }), pane: 'areas',
      style: areaStyle,
      onEachFeature: (f, layer) => {
        const p = f.properties;
        bindAreaTip(layer, p.Area_Name, true);
        layer.on('click', () => handlers.onAreaClick && handlers.onAreaClick(p.Project_Name, p.Area_Name));
      },
    }).addTo(map);

    // Zoomed out: one marker per project area, clustered
    areaMarkers = L.markerClusterGroup({
      clusterPane: 'areaPins', maxClusterRadius: 45, showCoverageOnHover: false, spiderfyOnMaxZoom: false,
      iconCreateFunction: c => {
        const n = c.getChildCount();
        const sz = n < 5 ? 38 : n < 15 ? 46 : 54;
        const fish = fishSet && c.getAllChildMarkers().some(m => m._pxFish);   // cluster holds an area for the chosen trout
        return L.divIcon({ html: '<span><b>' + n + '</b><small>areas</small></span>', className: 'px-cluster area' + (fish ? ' has-fish' : ''), iconSize: [sz, sz] });
      },
    }).addTo(map);
    areaMarkers.on('clustermouseover', e => {
      const n = e.layer.getChildCount();
      e.layer.bindTooltip(n + ' project areas · click to zoom in', { className: 'px-tip', direction: 'top', offset: [0, -16] }).openTooltip();
    });

    // Zoomed in: individual structures, no grouping. SVG (not canvas): a canvas layer swallows the mouse
    // over its whole area and blocks hover/click on the project-area outlines beneath it. With SVG, only
    // the points themselves catch the mouse (pane svg roots get pointer-events:none in styles.css).
    structLayer = L.layerGroup().addTo(map);
    structRenderer = L.svg({ pane: 'structs', padding: 0.3 });

    map.on('zoomend', applyZoom);
    // Close area hover cards before panes are hidden/shown by zoom (avoids orphaned sticky tooltips)
    map.on('zoomstart', () => { areaLayer.eachLayer(l => l.closeTooltip()); areaMarkers.eachLayer(l => l.closeTooltip()); });
    applyZoom();

    // Design specs: their own pane above the as-builts so rings stay clickable.
    // Two layers: "needs construction" (on) and "completed" (off until the visitor turns it on).
    map.createPane('specs'); map.getPane('specs').style.zIndex = 620;
    const specCluster = done => L.markerClusterGroup({
      disableClusteringAtZoom: 14, maxClusterRadius: 50, showCoverageOnHover: false, chunkedLoading: true, clusterPane: 'specs',
      iconCreateFunction: c => {
        const n = c.getChildCount();
        const sz = n < 25 ? 34 : n < 150 ? 42 : 52;
        return L.divIcon({ html: '<span>' + n + '</span>', className: 'px-cluster spec' + (done ? ' done' : ''), iconSize: [sz, sz] });
      },
    });
    specTodo = specCluster(false);
    specDone = specCluster(true);

    layersCtl = L.control.layers(bases, { 'Project areas': areaLayer, 'Project area markers': areaMarkers, 'As-built structures': structLayer }, { position: 'topright' }).addTo(map);
    initQuick();
    addQuick('structs', structLayer, 'Structures', '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6.5" fill="#2b83ba" stroke="#fff" stroke-width="2"/></svg>',
      'Show or hide as-built low-tech structures (they appear as you zoom in)');
    addLegend();

    // Popup buttons (event delegation)
    map.getContainer().addEventListener('click', e => {
      const b = e.target.closest('[data-open-structure]');
      if (b) handlers.onOpenStructurePhotos && handlers.onOpenStructurePhotos(+b.dataset.openStructure);
      const c = e.target.closest('[data-copy]');
      if (c) {
        navigator.clipboard && navigator.clipboard.writeText(c.dataset.copy).then(() => { c.textContent = 'Copied ✓'; }, () => {});
      }
    });
  }

  let selArea = null, selProject = null, fishSet = null, structRenderer;

  function applyZoom() {
    const z = map.getZoom(), Z = C.mapZoom;
    map.getPane('structs').style.display = z >= Z.structuresMin ? '' : 'none';
    map.getPane('areas').style.display = z >= Z.polygonsMin ? '' : 'none';
    map.getPane('areaPins').style.display = z <= Z.areaMarkersMax ? '' : 'none';
    document.body.classList.toggle('map-zoomed-out', z < Z.structuresMin);
  }

  function areaStyle(f) {
    const p = f.properties;
    const isSel = selArea && p.Area_Name === selArea;
    const inProj = selProject && p.Project_Name === selProject;
    if (!isSel && fishSet && fishSet.has(p.Area_Name)) {   // project areas where the chosen native trout occurs
      return { className: 'px-area', color: '#ff9f1c', weight: 10, opacity: 0.95, fillColor: '#ff9f1c', fillOpacity: 0.18 };
    }
    return {
      className: 'px-area',
      color: isSel ? '#ffd166' : inProj ? '#fff8dc' : '#f6f1d8',
      weight: isSel ? 11 : inProj ? 9 : 7,
      opacity: isSel ? 0.95 : 0.8,
      fillColor: isSel ? '#ffd166' : '#ffffff',
      fillOpacity: isSel ? 0.16 : 0.08,
    };
  }

  // Rich hover card for a project area (polygon or zoomed-out marker)
  function bindAreaTip(layer, area, sticky) {
    layer.bindTooltip(() => areaTipHtml(area), {
      sticky, direction: 'top', offset: sticky ? [0, -14] : [0, -16], opacity: 1, className: 'px-area-tip',
    });
  }
  function areaTipHtml(area) {
    const i = handlers.areaInfo ? handlers.areaInfo(area) : null;
    if (!i) return '<b>' + U.esc(area) + '</b>';
    const chips = i.structures
      ? '<span class="tt-chip c-struct">' + i.structures.toLocaleString() + ' structures</span>' +
        (i.years ? '<span class="tt-chip c-years">' + U.esc(i.years) + '</span>' : '') +
        (i.photos ? '<span class="tt-chip c-photos">' + i.photos.toLocaleString() + ' photos</span>' : '')
      : '';
    return '<div class="tt">' +
      (i.img ? '<div class="tt-img"><img src="' + U.sized(i.img, 480) + '" alt=""></div>' : '') +
      '<div class="tt-body"><div class="tt-proj">' + U.esc(i.project || '') + '</div>' +
      '<div class="tt-name">' + U.esc(area) + '</div>' +
      (chips ? '<div class="tt-chips">' + chips + '</div>' : '') +
      (i.subwatershed ? '<div class="tt-ws">' + U.esc(i.subwatershed) + '</div>' : '') +
      (i.salmonids && i.salmonids.length ? '<div class="tt-fish">' + i.salmonids.map(n => '<i class="fish-pill">' + U.esc(n) + '</i>').join('') + '</div>' : '') +
      '<div class="tt-cta">Click for more information →</div></div></div>';
  }

  const pinIcon = (sel, fish) => L.divIcon({ className: 'px-area-pin' + (sel ? ' sel' : '') + (fish ? ' fish' : ''), iconSize: [22, 22], html: '<i></i>' });

  function setAreas(features) {
    areaLayer.clearLayers();
    areaLayer.addData({ type: 'FeatureCollection', features });
    areaMarkers.clearLayers(); areaMarkerByName.clear();
    const pins = [];
    areaLayer.eachLayer(l => {
      const p = l.feature.properties;
      if (areaMarkerByName.has(p.Area_Name)) return;   // duplicate polygons share one marker
      const m = L.marker(l.getBounds().getCenter(), {
        pane: 'areaPins',
        icon: pinIcon(false),
        title: '', keyboard: true, alt: p.Area_Name,
      });
      bindAreaTip(m, p.Area_Name, false);
      m.on('click', () => handlers.onAreaClick && handlers.onAreaClick(p.Project_Name, p.Area_Name));
      areaMarkerByName.set(p.Area_Name, m); pins.push(m);
    });
    areaMarkers.addLayers(pins);
  }

  function highlight(project, area) {
    selProject = project; selArea = area;
    areaLayer.setStyle(areaStyle);
    areaMarkerByName.forEach((m, name) => {
      const sel = name === area;
      if (m._pxSel !== sel) { m._pxSel = sel; m.setIcon(pinIcon(sel, m._pxFish)); }   // works even while inside a cluster
    });
  }

  // Highlight the project areas where a chosen native trout occurs (names: array of Area_Name, or null to clear)
  function highlightFish(names) {
    const next = names && names.length ? new Set(names) : null;
    const key = next ? [...next].sort().join('|') : '';
    if (key === (fishSet ? [...fishSet].sort().join('|') : '')) return;
    fishSet = next;
    areaLayer.setStyle(areaStyle);
    areaMarkerByName.forEach((m, name) => {
      const fish = !!(fishSet && fishSet.has(name));
      if (m._pxFish !== fish) { m._pxFish = fish; m.setIcon(pinIcon(m._pxSel, fish)); }
    });
    areaMarkers.refreshClusters();
  }

  function popupHtml(s) {
    const thumb = s.photos[0]
      ? '<img class="pop-thumb" src="' + U.sized(s.photos[0].url, 600) + '" alt="" loading="lazy">' : '';
    const dims = [s.L, s.W, s.H].some(v => v != null)
      ? '<div><span>Size (L×W×H)</span>' + [s.L, s.W, s.H].map(v => v == null ? '–' : v).join(' × ') + '</div>' : '';
    const btn = s.photos.length
      ? '<button class="btn btn-primary btn-sm" data-open-structure="' + s.oid + '">View ' + s.photos.length + ' photo' + (s.photos.length > 1 ? 's' : '') + '</button>' : '<p class="muted">No photos yet</p>';
    return '<div class="pop">' + thumb +
      '<div class="pop-body"><div class="pop-type"><i style="background:' + colorFor(s.type) + '"></i>' + U.esc(s.type) +
      (s.key ? ' <span class="badge">Monitoring visits</span>' : '') + '</div>' +
      '<div class="pop-area">' + U.esc(s.area || '') + ' · ' + U.esc(s.project || '') + '</div>' +
      '<div class="pop-grid"><div><span>Built</span>' + U.fmtDate(s.dateBuilt, s.year) + '</div>' + dims +
      (s.mimics ? '<div><span>Mimics</span>' + U.esc(s.mimics) + '</div>' : '') + '</div>' +
      (s.comments ? '<p class="pop-notes">' + U.esc(s.comments) + '</p>' : '') + btn + '</div></div>';
  }

  // ---------- Quick layer switches (upper left): structures, structure designs, photo points ----------
  // One button per layer. Buttons toggle the layer itself, so they stay in step with the layer control.
  let quickBox = null;
  const quick = new Map();   // key -> { btn, layer, onToggle }
  function initQuick() {
    const ctl = L.control({ position: 'topleft' });
    ctl.onAdd = () => {
      quickBox = L.DomUtil.create('div', 'px-quick');
      quickBox.setAttribute('role', 'group'); quickBox.setAttribute('aria-label', 'Map layers');
      L.DomEvent.disableClickPropagation(quickBox); L.DomEvent.disableScrollPropagation(quickBox);
      return quickBox;
    };
    ctl.addTo(map);
    map.on('layeradd layerremove', e => { for (const q of quick.values()) if (e.layer === q.layer) { refreshQuick(); break; } });
  }
  // onToggle(on): optional; when given, the app owns the on/off state (photo points)
  function addQuick(key, layer, label, icon, title, onToggle) {
    if (!quickBox || quick.has(key)) return;
    const b = L.DomUtil.create('button', 'qt qt-' + key, quickBox);
    b.type = 'button'; b.title = title; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = icon + '<span>' + label + '</span>';
    b.onclick = () => {
      const on = !map.hasLayer(layer);
      if (onToggle) onToggle(on); else if (on) map.addLayer(layer); else map.removeLayer(layer);
    };
    quick.set(key, { btn: b, layer });
    refreshQuick();
  }
  function refreshQuick() {
    quick.forEach(q => {
      const on = map.hasLayer(q.layer);
      q.btn.classList.toggle('on', on); q.btn.setAttribute('aria-pressed', String(on));
    });
  }

  function setStructures(list) {
    structLayer.clearLayers();
    list.forEach(s => {
      const m = L.circleMarker([s.lat, s.lng], {
        renderer: structRenderer, pane: 'structs',
        radius: s.key ? 7 : 5.5, color: s.key ? '#0c2d48' : '#ffffff', weight: s.key ? 2.5 : 1.5,
        fillColor: colorFor(s.type), fillOpacity: 0.95,
      });
      m.bindPopup(() => popupHtml(s), { maxWidth: 300, minWidth: 260, className: 'px-popup' });
      structLayer.addLayer(m);
    });
  }

  // ---------- Design specs ----------
  const specColor = t => (PX.design ? PX.design.colorFor(t) : '#9aa5b1');

  function specPopup(sp) {
    const ll = sp.lat.toFixed(6) + ', ' + sp.lng.toFixed(6);
    const status = sp.status === 'done'
      ? '<div class="pop-status built">✓ Completed' + (sp.dateCompleted ? ' ' + U.fmtDate(sp.dateCompleted) : '') + '</div>'
      : '<div class="pop-status todo">Needs construction</div>';
    const row = (k, v) => (v == null || v === '' ? '' : '<div><span>' + k + '</span>' + v + '</div>');
    return '<div class="pop"><div class="pop-body"><div class="pop-kicker">Structure spec #' + sp.oid + '</div>' +
      '<div class="pop-type"><i class="ring" style="border-color:' + specColor(sp.specType) + '"></i>' + U.esc(sp.specType) + '</div>' +
      '<div class="pop-area">' + U.esc(sp.area || '') + ' · ' + U.esc(sp.project || '') + '</div>' + status +
      '<div class="pop-grid">' + row('Structure type', U.esc(sp.structureType || '')) + row('Structures', sp.n) +
      row('Est. posts', sp.posts) + row('Specified', sp.dateSpecified ? U.fmtDate(sp.dateSpecified) : '') +
      '<div><span>Location</span>' + ll + '</div></div>' +
      (sp.notes ? '<p class="pop-notes">' + U.esc(sp.notes) + '</p>' : '') +
      (sp.status === 'done' && sp.completionNotes ? '<p class="pop-notes"><b>Completion:</b> ' + U.esc(sp.completionNotes) + '</p>' : '') +
      '<div class="pop-actions">' +
      '<a class="btn btn-sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + sp.lat.toFixed(6) + ',' + sp.lng.toFixed(6) + '">Directions</a>' +
      '<button class="btn btn-sm" data-copy="' + ll + '">Copy coords</button></div></div></div>';
  }

  function enableSpecs(on) {
    if (!on || !specTodo || map.hasLayer(specTodo)) return;
    map.addLayer(specTodo);
    layersCtl.addOverlay(specTodo, 'Specs: needs construction');
    if (C.design && C.design.showCompletedOnMap) map.addLayer(specDone);
    layersCtl.addOverlay(specDone, 'Specs: completed');
    addSpecLegend();
    addQuick('specs', specTodo, 'Designs', '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6" fill="#fff" stroke="#e09f3e" stroke-width="3.2"/></svg>',
      'Show or hide structure designs that need construction (completed designs are in the layer control)');
  }

  function setSpecs(list) {
    if (!specTodo) return;
    specTodo.clearLayers(); specDone.clearLayers(); specMarkers.clear();
    const mk = sp => {
      const col = specColor(sp.specType), done = sp.status === 'done';
      const m = L.marker([sp.lat, sp.lng], {
        pane: 'specs', done,
        icon: L.divIcon({ className: 'spec-ico' + (done ? ' built' : ''), iconSize: [18, 18],
          html: '<i style="border-color:' + col + ';' + (done ? 'background:' + col : '') + '"></i>' }),
        title: sp.specType + (done ? ' (completed)' : ' (needs construction)'),
      });
      m.bindPopup(() => specPopup(sp), { maxWidth: 300, minWidth: 260, className: 'px-popup' });
      specMarkers.set(sp.oid, m);
      return m;
    };
    const todo = list.filter(sp => sp.status === 'todo');
    specTodo.addLayers(todo.map(mk));
    specDone.addLayers(list.filter(sp => sp.status === 'done').map(mk));
  }

  function focusSpec(oid) {
    const m = specMarkers.get(oid);
    if (!m) return;
    const layer = m.options.done ? specDone : specTodo;
    if (!map.hasLayer(layer)) map.addLayer(layer);
    map.flyTo(m.getLatLng(), 18, { duration: 0.8 });
    map.once('moveend', () => layer.zoomToShowLayer(m, () => m.openPopup()));
  }

  // Spec rows in the legend, by Spec_Type (added once the spec layer loads)
  function addSpecLegend() {
    const body = map.getContainer().querySelector('.px-legend .legend-body');
    if (!body || body.querySelector('.lg-spec')) return;
    const types = Object.keys((C.design && C.design.specTypeColors) || {}).filter(k => k !== 'default');
    const html = '<div class="lg-spec lg-sub">Structure specs (rings)</div>' +
      types.map(t => '<div class="lg-spec"><i class="ring" style="border-color:' + specColor(t) + '"></i>' + U.esc(t) + '</div>').join('') +
      '<div class="lg-spec"><i class="ring filled"></i>Completed spec (turn on in layers)</div>';
    const anchor = body.querySelector('.area-pin');
    if (anchor) anchor.parentNode.insertAdjacentHTML('beforebegin', html); else body.insertAdjacentHTML('beforeend', html);
  }

  function fitTo(latlngs, maxZoom) {
    if (!latlngs || !latlngs.length) return;
    const b = L.latLngBounds(latlngs);
    if (b.isValid()) map.flyToBounds(b, { padding: [40, 40], maxZoom: maxZoom || 16, duration: 0.8 });
  }

  function boundsOfAreas(features) {
    const pts = [];
    features.forEach(f => L.geoJSON(f).eachLayer(l => { const b = l.getBounds(); pts.push(b.getSouthWest(), b.getNorthEast()); }));
    return pts;
  }

  function home() { map.flyTo(C.initialView.center, C.initialView.zoom, { duration: 0.8 }); }

  function addLegend() {
    const lg = L.control({ position: 'bottomleft' });
    lg.onAdd = () => {
      const d = L.DomUtil.create('div', 'px-legend');
      const items = Object.keys(C.typeColors).filter(k => k !== 'default');
      d.innerHTML = '<button class="legend-toggle" type="button">Legend</button><div class="legend-body">' +
        items.map(k => '<div><i style="background:' + C.typeColors[k] + '"></i>' + k + '</div>').join('') +
        '<div><i class="key"></i>Structure with monitoring visits</div>' +
        '<div><i class="area-pin"></i>Project area (zoomed out)</div>' +
        '<div><i class="poly soft"></i>Project area, approximate extent</div>' +
        '<p class="lg-note">Structures appear as you zoom in.</p></div>';
      L.DomEvent.disableClickPropagation(d);
      d.querySelector('.legend-toggle').onclick = () => d.classList.toggle('collapsed');
      d.classList.add('collapsed');
      return d;
    };
    lg.addTo(map);
  }

  function invalidate() { map && setTimeout(() => map.invalidateSize(), 50); }

  // ---------- Repeat photo points ----------
  // Off until the visitor turns them on (map button, layer control, or the Photo points sidebar tab).
  // Marker = camera badge; the soft wedge behind it points the way the photo faces (Photo_Direction).
  let ppLayer = null, ppSel = null, ppKey = '';
  const ppMarkers = new Map();
  const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9 4.5 7.6 6.5H4.5A1.5 1.5 0 0 0 3 8v10a1.5 1.5 0 0 0 1.5 1.5h15A1.5 1.5 0 0 0 21 18V8a1.5 1.5 0 0 0-1.5-1.5h-3.1L15 4.5H9Zm3 4a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"/></svg>';

  function ppIcon(pp, sel) {
    const deg = PX.photoPoints.dirDeg(pp);
    return L.divIcon({
      className: 'pp-ico' + (sel ? ' sel' : '') + (pp.repeats.length ? '' : ' solo'), iconSize: [26, 26],
      html: (deg != null ? '<b style="transform:rotate(' + deg + 'deg)"></b>' : '') + '<i>' + CAM + '</i>',
    });
  }

  function enablePhotoPoints() {
    if (ppLayer) return;
    map.createPane('photoPts'); map.getPane('photoPts').style.zIndex = 630;
    ppLayer = L.markerClusterGroup({
      clusterPane: 'photoPts', disableClusteringAtZoom: 15, maxClusterRadius: 40, showCoverageOnHover: false, spiderfyOnMaxZoom: false,
      iconCreateFunction: c => {
        const n = c.getChildCount(), sz = n < 10 ? 36 : n < 50 ? 42 : 48;
        return L.divIcon({ html: '<span>' + CAM + '<b>' + n + '</b></span>', className: 'px-cluster pp', iconSize: [sz, sz] });
      },
    });
    ppLayer.on('clustermouseover', e => {
      e.layer.bindTooltip(e.layer.getChildCount() + ' photo points · click to zoom in', { className: 'px-tip', direction: 'top', offset: [0, -16] }).openTooltip();
    });
    layersCtl.addOverlay(ppLayer, 'Repeat photo points');
    map.on('overlayadd overlayremove', e => {
      if (e.layer === ppLayer && handlers.onPhotoPointsToggle) handlers.onPhotoPointsToggle(e.type === 'overlayadd');
    });
    addQuick('pp', ppLayer, 'Photo Points', CAM, 'Show or hide repeat photo points',
      on => handlers.onPhotoPointsToggle && handlers.onPhotoPointsToggle(on));
    const body = map.getContainer().querySelector('.px-legend .legend-body');
    const anchor = body && body.querySelector('.area-pin');
    const row = '<div class="lg-pp"><i class="pp-lg"></i>Repeat photo point (wedge = view direction)</div>';
    if (anchor) anchor.parentNode.insertAdjacentHTML('beforebegin', row); else if (body) body.insertAdjacentHTML('beforeend', row);
  }

  function showPhotoPoints(on) {
    if (!ppLayer) return;
    if (on && !map.hasLayer(ppLayer)) map.addLayer(ppLayer);
    if (!on && map.hasLayer(ppLayer)) map.removeLayer(ppLayer);
  }

  function ppTipHtml(pp) {
    const img = PX.photoPoints.thumbOf(pp), n = pp.repeats.length;
    return '<div class="tt">' + (img ? '<div class="tt-img"><img src="' + U.sized(img, 480) + '" alt=""></div>' : '') +
      '<div class="tt-body pp-tt"><div class="tt-proj">' + U.esc(pp.area) + '</div><div class="tt-name">' + U.esc(pp.name) + '</div>' +
      '<div class="tt-chips">' + (n ? '<span class="tt-chip c-photos">' + n + ' repeat photo' + (n === 1 ? '' : 's') + '</span>' : '<span class="tt-chip c-plain">Baseline photo only</span>') +
      (pp.years ? '<span class="tt-chip c-years">' + U.esc(pp.years) + '</span>' : '') +
      (pp.direction ? '<span class="tt-chip c-plain">Facing ' + U.esc(pp.direction) + '</span>' : '') + '</div>' +
      '<div class="tt-cta">Click to browse its photos →</div></div></div>';
  }

  // list: photo points that pass the project / area filters. Markers are rebuilt only when the list changes.
  function setPhotoPoints(list) {
    if (!ppLayer) return;
    const key = list.map(pp => pp.oid).join(',');
    if (key === ppKey) return;
    ppKey = key;
    ppLayer.clearLayers(); ppMarkers.clear();
    ppLayer.addLayers(list.map(pp => {
      const sel = pp.oid === ppSel;
      const m = L.marker([pp.lat, pp.lng], { pane: 'photoPts', icon: ppIcon(pp, sel), keyboard: true, alt: pp.name, zIndexOffset: sel ? 1000 : 0 });
      m._pp = pp;
      m.bindTooltip(() => ppTipHtml(pp), { direction: 'top', offset: [0, -14], opacity: 1, className: 'px-area-tip pp-tip' });
      m.on('click', () => handlers.onPhotoPointClick && handlers.onPhotoPointClick(pp.oid));
      ppMarkers.set(pp.oid, m);
      return m;
    }));
  }

  function highlightPhotoPoint(oid) {
    oid = oid ? +oid : null;
    if (oid === ppSel) return;
    const prev = ppMarkers.get(ppSel);
    ppSel = oid;
    [prev, ppMarkers.get(oid)].forEach(m => {
      if (!m) return;
      const sel = m._pp.oid === ppSel;
      m.setIcon(ppIcon(m._pp, sel)); m.setZIndexOffset(sel ? 1000 : 0);
    });
  }

  function focusPhotoPoint(oid) {
    const m = ppMarkers.get(+oid);
    if (!m) return;
    map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 17), { duration: 0.8 });
  }

  PX.map = { init, setAreas, setStructures, setSpecs, enableSpecs, focusSpec, highlight, highlightFish, fitTo, boundsOfAreas, home, invalidate, colorFor,
    enablePhotoPoints, showPhotoPoints, setPhotoPoints, highlightPhotoPoint, focusPhotoPoint };
})();
