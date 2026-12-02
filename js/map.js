/* Map: Leaflet + markercluster. Project-area polygons and as-built structure points. */
(function () {
  const C = PX.config;
  const U = PX.util;
  let map, areaLayer, cluster, specLayer, layersCtl, handlers = {};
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

    areaLayer = L.geoJSON(null, {
      style: areaStyle,
      onEachFeature: (f, layer) => {
        const p = f.properties;
        layer.bindTooltip('<b>' + U.esc(p.Area_Name || '') + '</b><br>' + U.esc(p.Project_Name || ''), { sticky: true, className: 'px-tip' });
        layer.on('click', () => handlers.onAreaClick && handlers.onAreaClick(p.Project_Name, p.Area_Name));
      },
    }).addTo(map);

    cluster = L.markerClusterGroup({
      disableClusteringAtZoom: 14, maxClusterRadius: 50, showCoverageOnHover: false, chunkedLoading: true,
      iconCreateFunction: c => {
        const n = c.getChildCount();
        const sz = n < 25 ? 34 : n < 150 ? 42 : 52;
        return L.divIcon({ html: '<span>' + n + '</span>', className: 'px-cluster', iconSize: [sz, sz] });
      },
    });
    map.addLayer(cluster);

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

    layersCtl = L.control.layers(bases, { 'Project areas': areaLayer, 'As-built structures': cluster }, { position: 'topright' }).addTo(map);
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

  let selArea = null, selProject = null, builtAreas = new Set();
  function areaStyle(f) {
    const p = f.properties;
    const built = builtAreas.has(p.Area_Name);
    const isSel = selArea && p.Area_Name === selArea;
    const inProj = selProject && p.Project_Name === selProject;
    return {
      color: isSel ? '#ffd166' : inProj ? '#ffffff' : built ? '#f4f1de' : '#c9d6df',
      weight: isSel ? 3.5 : inProj ? 2.5 : 1.8,
      dashArray: built ? null : '5 5',
      fillColor: isSel ? '#ffd166' : '#ffffff',
      fillOpacity: isSel ? 0.08 : 0.04,
    };
  }

  function setAreas(features, built) {
    builtAreas = built;
    areaLayer.clearLayers();
    areaLayer.addData({ type: 'FeatureCollection', features });
  }

  function highlight(project, area) {
    selProject = project; selArea = area;
    areaLayer.setStyle(areaStyle);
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
    cluster.clearLayers();
    const markers = list.map(s => {
      const m = L.circleMarker([s.lat, s.lng], {
        radius: s.key ? 8 : 6, color: s.key ? '#0c2d48' : '#ffffff', weight: s.key ? 2.5 : 1.5,
        fillColor: colorFor(s.type), fillOpacity: 0.95,
      });
      m.bindPopup(() => popupHtml(s), { maxWidth: 300, minWidth: 260, className: 'px-popup' });
      return m;
    });
    cluster.addLayers(markers);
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
        '<div><i class="poly built"></i>Project area (built)</div>' +
        '<div><i class="poly planned"></i>Project area (planned / no structures yet)</div></div>';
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
