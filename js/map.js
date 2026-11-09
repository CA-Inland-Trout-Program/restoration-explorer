/* Map: Leaflet + markercluster. Project-area polygons and as-built structure points. */
(function () {
  const C = PX.config;
  const U = PX.util;
  let map, areaLayer, cluster, handlers = {};

  const colorFor = t => C.typeColors[t] || C.typeColors.default;

  function init(h) {
    handlers = h;
    map = L.map('map', { zoomControl: false, worldCopyJump: true })
      .setView(C.initialView.center, C.initialView.zoom);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ imperial: true, metric: true, position: 'bottomright' }).addTo(map);

    const bases = {};
    C.basemaps.forEach((b, i) => {
      const l = L.tileLayer(b.url, { attribution: b.attribution, maxZoom: b.maxZoom || 19, maxNativeZoom: b.maxNativeZoom });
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

    L.control.layers(bases, { 'Project areas': areaLayer, 'As-built structures': cluster }, { position: 'topright' }).addTo(map);
    addLegend();

    // Popup buttons (event delegation)
    map.getContainer().addEventListener('click', e => {
      const b = e.target.closest('[data-open-structure]');
      if (b) handlers.onOpenStructurePhotos && handlers.onOpenStructurePhotos(+b.dataset.openStructure);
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
      ? '<img class="pop-thumb" src="' + s.photos[0].url + '" alt="" loading="lazy">' : '';
    const dims = [s.L, s.W, s.H].some(v => v != null)
      ? '<div><span>Size (L×W×H)</span>' + [s.L, s.W, s.H].map(v => v == null ? '–' : v).join(' × ') + '</div>' : '';
    const btn = s.photos.length
      ? '<button class="btn btn-primary btn-sm" data-open-structure="' + s.oid + '">View ' + s.photos.length + ' photo' + (s.photos.length > 1 ? 's' : '') + '</button>' : '<p class="muted">No photos yet</p>';
    return '<div class="pop">' + thumb +
      '<div class="pop-body"><div class="pop-type"><i style="background:' + colorFor(s.type) + '"></i>' + U.esc(s.type) +
      (s.key ? ' <span class="badge">Key structure</span>' : '') + '</div>' +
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
      d.innerHTML = '<button class="legend-toggle" type="button">Legend ▾</button><div class="legend-body">' +
        items.map(k => '<div><i style="background:' + C.typeColors[k] + '"></i>' + k + '</div>').join('') +
        '<div><i class="key"></i>Key structure (repeat-photo site)</div>' +
        '<div><i class="poly built"></i>Project area (built)</div>' +
        '<div><i class="poly planned"></i>Project area (planned / no structures yet)</div></div>';
      L.DomEvent.disableClickPropagation(d);
      d.querySelector('.legend-toggle').onclick = () => d.classList.toggle('collapsed');
      if (window.innerWidth < 800) d.classList.add('collapsed');
      return d;
    };
    lg.addTo(map);
  }

  function invalidate() { map && setTimeout(() => map.invalidateSize(), 50); }

  PX.map = { init, setAreas, setStructures, highlight, fitTo, boundsOfAreas, home, invalidate, colorFor };
})();
