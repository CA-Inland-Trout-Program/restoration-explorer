/* Map: Leaflet + markercluster.
 * Zoomed out: one marker per project area (clustered). Zoomed in: soft-edged project area polygons
 * (approximate extents) and individual as-built structure points. Thresholds live in config.mapZoom. */
(function () {
  const C = PX.config;
  const U = PX.util;
  let map, areaLayer, areaMarkers, structLayer, specLayer, layersCtl, handlers = {};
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
        return L.divIcon({ html: '<span><b>' + n + '</b><small>areas</small></span>', className: 'px-cluster area', iconSize: [sz, sz] });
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

    // Design specs: their own pane above the as-builts so rings stay clickable
    map.createPane('specs'); map.getPane('specs').style.zIndex = 620;
    specLayer = L.markerClusterGroup({
      disableClusteringAtZoom: 14, maxClusterRadius: 50, showCoverageOnHover: false, chunkedLoading: true, clusterPane: 'specs',
      iconCreateFunction: c => {
        const ms = c.getAllChildMarkers();
        const todo = ms.filter(m => !m.options.built).length;
        const sz = ms.length < 25 ? 34 : ms.length < 150 ? 42 : 52;
        return L.divIcon({ html: '<span>' + todo + '</span>', className: 'px-cluster spec' + (todo ? '' : ' done'), iconSize: [sz, sz] });
      },
    });

    layersCtl = L.control.layers(bases, { 'Project areas': areaLayer, 'Project area markers': areaMarkers, 'As-built structures': structLayer }, { position: 'topright' }).addTo(map);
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

  let selArea = null, selProject = null, structRenderer;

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

  const pinIcon = sel => L.divIcon({ className: 'px-area-pin' + (sel ? ' sel' : ''), iconSize: [22, 22], html: '<i></i>' });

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
      if (m._pxSel !== sel) { m._pxSel = sel; m.setIcon(pinIcon(sel)); }   // works even while inside a cluster
    });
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
  function specPopup(sp) {
    const dims = [sp.L, sp.W, sp.H].some(v => v != null)
      ? '<div><span>Size (L×W×H)</span>' + [sp.L, sp.W, sp.H].map(v => v == null ? '–' : v).join(' × ') + '</div>' : '';
    const ll = sp.lat.toFixed(6) + ', ' + sp.lng.toFixed(6);
    const s = sp.match;
    const built = sp.built
      ? '<div class="pop-status built">✓ Built' + (s && s.dateBuilt ? ' ' + U.fmtDate(s.dateBuilt, s.year) : '') + (s && s.type !== sp.type ? ' as ' + U.esc(s.type) : '') + '</div>'
      : '<div class="pop-status todo">To build</div>';
    const photo = s && s.photos.length
      ? '<img class="pop-thumb" src="' + U.sized(s.photos[0].url, 600) + '" alt="" loading="lazy">' : '';
    return '<div class="pop">' + photo + '<div class="pop-body"><div class="pop-kicker">Design spec #' + sp.oid + '</div>' +
      '<div class="pop-type"><i class="ring" style="border-color:' + colorFor(sp.type) + '"></i>' + U.esc(sp.type) + '</div>' +
      '<div class="pop-area">' + U.esc(sp.area || '') + ' · ' + U.esc(sp.project || '') + '</div>' + built +
      '<div class="pop-grid">' + dims + (sp.priority ? '<div><span>Priority</span>' + U.esc(sp.priority) + '</div>' : '') +
      '<div><span>Location</span>' + ll + '</div></div>' +
      (sp.notes ? '<p class="pop-notes">' + U.esc(sp.notes) + '</p>' : '') +
      '<div class="pop-actions">' +
      (s && s.photos.length ? '<button class="btn btn-primary btn-sm" data-open-structure="' + s.oid + '">As-built photos</button>' : '') +
      '<a class="btn btn-sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + sp.lat.toFixed(6) + ',' + sp.lng.toFixed(6) + '">Directions</a>' +
      '<button class="btn btn-sm" data-copy="' + ll + '">Copy coords</button></div></div></div>';
  }

  function enableSpecs(on) {
    if (!specLayer) return;
    if (on && !map.hasLayer(specLayer)) { map.addLayer(specLayer); layersCtl.addOverlay(specLayer, 'Design specs'); }
  }

  function setSpecs(list) {
    if (!specLayer) return;
    specLayer.clearLayers(); specMarkers.clear();
    specLayer.addLayers(list.map(sp => {
      const col = colorFor(sp.type);
      const m = L.marker([sp.lat, sp.lng], {
        pane: 'specs', built: sp.built,
        icon: L.divIcon({ className: 'spec-ico' + (sp.built ? ' built' : ''), iconSize: [18, 18],
          html: '<i style="border-color:' + col + ';' + (sp.built ? 'background:' + col : '') + '"></i>' }),
        title: sp.type + (sp.built ? ' (built)' : ' (to build)'),
      });
      m.bindPopup(() => specPopup(sp), { maxWidth: 300, minWidth: 260, className: 'px-popup' });
      specMarkers.set(sp.oid, m);
      return m;
    }));
  }

  function focusSpec(oid) {
    const m = specMarkers.get(oid);
    if (!m) return;
    map.flyTo(m.getLatLng(), 18, { duration: 0.8 });
    map.once('moveend', () => specLayer.zoomToShowLayer(m, () => m.openPopup()));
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
        '<div class="lg-spec"><i class="ring"></i>Design spec, to build</div>' +
        '<div class="lg-spec"><i class="ring filled"></i>Design spec, built</div>' +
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

  PX.map = { init, setAreas, setStructures, setSpecs, enableSpecs, focusSpec, highlight, fitTo, boundsOfAreas, home, invalidate, colorFor };
})();
