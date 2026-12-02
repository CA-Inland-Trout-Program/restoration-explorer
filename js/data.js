/* Data access: reads the live AGOL view layers over the ArcGIS REST API.
 * No caching layer and no build step: every page load is a fresh read of AGOL.
 */
(function () {
  const C = PX.config;

  // GET by default (lets AGOL's CDN cache public responses briefly); POST for requests
  // with long parameter lists such as objectIds, which 404 as GET.
  async function getJSON(url, params, method) {
    const qs = new URLSearchParams(Object.assign({ f: 'json' }, params));
    const res = method === 'POST'
      ? await fetch(url, { method: 'POST', body: qs, credentials: 'omit' })
      : await fetch(url + '?' + qs.toString(), { credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' from ' + url);
    const j = await res.json();
    if (j.error) throw new Error((j.error.message || 'ArcGIS error') + ' — ' + url);
    return j;
  }

  // Page through a layer (maxRecordCount is 1000 on the structures view).
  async function queryAll(layerUrl, params) {
    const out = [];
    let offset = 0;
    for (;;) {
      const j = await getJSON(layerUrl + '/query', Object.assign({
        where: '1=1', outSR: 4326, resultOffset: offset, resultRecordCount: 1000,
        orderByFields: 'objectid',
      }, params));
      const feats = j.features || [];
      out.push(...feats);
      if (!j.exceededTransferLimit || feats.length === 0) break;
      offset += feats.length;
    }
    return out;
  }

  async function queryAttachments(layerUrl, oids) {
    const chunks = [];
    for (let i = 0; i < oids.length; i += 400) chunks.push(oids.slice(i, i + 400));
    const results = await Promise.all(chunks.map(ch =>
      getJSON(layerUrl + '/queryAttachments', { objectIds: ch.join(','), returnUrl: true }, 'POST')
    ));
    return results.flatMap(r => r.attachmentGroups || []);
  }

  // Ask only for fields the layer actually has. Schemas change during QAQC (e.g. a field is
  // removed or renamed); one missing name makes AGOL reject the whole query, so filter first.
  const layerInfo = new Map();
  async function fieldsFor(layerUrl, wanted) {
    if (!layerInfo.has(layerUrl)) layerInfo.set(layerUrl, getJSON(layerUrl, {}));
    const info = await layerInfo.get(layerUrl);
    const have = new Map((info.fields || []).map(f => [f.name.toLowerCase(), f.name]));
    const ok = [], missing = [];
    wanted.filter(Boolean).forEach(n => { const real = have.get(n.toLowerCase()); real ? ok.push(real) : missing.push(n); });
    if (missing.length) console.warn('[PX] ' + (info.name || layerUrl) + ': field(s) not found, skipped: ' + missing.join(', ') + ' (update js/config.js)');
    return ok;
  }

  const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
  const normGuid = g => (g || '').replace(/[{}]/g, '').toLowerCase();
  const yearOf = ms => (ms ? String(new Date(ms).getFullYear()) : null);

  async function load(onProgress) {
    const S = C.services;
    onProgress && onProgress('Loading project areas and structures…');

    const [paFields, stFields, viFields] = await Promise.all([
      fieldsFor(S.projectAreas, C.fields.projectAreas),
      fieldsFor(S.structures, C.fields.structures),
      fieldsFor(S.visits, C.fields.visits),
    ]);
    const [areasGJ, structFeats, visitFeats] = await Promise.all([
      getJSON(S.projectAreas + '/query', {
        where: '1=1', outFields: paFields.join(','), outSR: 4326, f: 'geojson',
      }),
      queryAll(S.structures, { outFields: stFields.join(','), returnGeometry: true }),
      queryAll(S.visits, { outFields: viFields.join(','), returnGeometry: false }),
    ]);

    // --- Project areas
    const areas = (areasGJ.features || []).filter(f => {
      const p = f.properties;
      p.Project_Name = clean(p.Project_Name);
      p.Area_Name = clean(p.Area_Name);
      return !C.excludeProjects.includes(p.Project_Name);
    });

    // Cover image for each project area = its first image attachment (kept live in AGOL;
    // swap the photo on the Project Areas feature to change the card).
    const areaImages = new Map();
    try {
      const oidField = C.fields.projectAreas[0];
      const groups = await queryAttachments(S.projectAreas, areas.map(f => f.properties[oidField]));
      const byOid = new Map(areas.map(f => [f.properties[oidField], f.properties.Area_Name]));
      groups.forEach(g => {
        const name = byOid.get(g.parentObjectId);
        const img = g.attachmentInfos.find(PX.util.isImage);
        if (name && img && !areaImages.has(name)) areaImages.set(name, img.url);
      });
    } catch (e) { console.warn('[PX] project area images unavailable', e); }

    // --- Structures
    let unassigned = 0;
    const structures = [];
    for (const f of structFeats) {
      const a = f.attributes;
      if (!f.geometry) continue;
      const s = {
        oid: a.objectid,
        gid: normGuid(a.globalid),
        project: clean(a.Project_Name),
        area: clean(a.Area_Name),
        reach: clean(a.Reach_Name),
        dateBuilt: a.Date_Built || null,
        year: clean(a.Year_Built) || yearOf(a.Date_Built),
        type: clean(a.Structure_Type) || 'Unspecified',
        key: a.Key_Structure === C.keyStructureCode,
        comments: clean(a.Structure_Comments),
        mimics: clean(a.Structure_Mimics),
        headcut: clean(a.Headcut_Treatment),
        L: a.Structure_Length, W: a.Structure_Width, H: a.Structure_Height,
        keyDesc: clean(a.Key_Structure_Photo_Description),
        lat: f.geometry.y, lng: f.geometry.x,
        photos: [],
      };
      if (C.excludeProjects.includes(s.project)) continue;
      if (C.excludeStructureTypes.includes(s.type)) continue;
      if (!s.area) { unassigned++; if (!C.showUnassignedStructures) continue; s.area = 'Unassigned'; }
      structures.push(s);
    }
    const byGid = new Map(structures.map(s => [s.gid, s]));
    const byOid = new Map(structures.map(s => [s.oid, s]));

    // --- Monitoring visits (related table Key_Structure_Visits, linked to the parent structure)
    const visits = [];
    for (const f of visitFeats) {
      const a = f.attributes;
      const parent = byGid.get(normGuid(a.parentglobalid));
      if (!parent) continue;
      visits.push({ oid: a.objectid, parent, date: a.Visit_Date || null, comments: clean(a.Visit_Comments) });
    }
    visits.forEach(v => { v.parent.key = true; });   // s.key = structure has monitoring visits
    const visitByOid = new Map(visits.map(v => [v.oid, v]));

    // --- Photos (attachments on both layers)
    onProgress && onProgress('Loading photos…');
    const [sGroups, vGroups] = await Promise.all([
      queryAttachments(S.structures, structures.map(s => s.oid)),
      queryAttachments(S.visits, visits.map(v => v.oid)),
    ]);

    const photos = [];
    for (const g of sGroups) {
      const s = byOid.get(g.parentObjectId);
      if (!s) continue;
      for (const at of g.attachmentInfos) {
        if (!PX.util.isImage(at)) continue;
        const p = { id: 's' + at.id, url: at.url, size: at.size, origName: at.name,
          kind: 'As-built', s, date: s.dateBuilt, comments: s.keyDesc || s.comments };
        s.photos.push(p); photos.push(p);
      }
    }
    for (const g of vGroups) {
      const v = visitByOid.get(g.parentObjectId);
      if (!v) continue;
      for (const at of g.attachmentInfos) {
        if (!PX.util.isImage(at)) continue;
        const p = { id: 'v' + at.id, url: at.url, size: at.size, origName: at.name,
          kind: 'Monitoring visit', s: v.parent, date: v.date, comments: v.comments };
        v.parent.photos.push(p); photos.push(p);
      }
    }
    structures.forEach(s => s.photos.sort((a, b) => (a.date || 0) - (b.date || 0)));

    if (unassigned) console.info('[PX] ' + unassigned + ' structures have no Area_Name (hidden; QAQC backlog).');

    return { areas, areaImages, structures, photos, visits, unassigned, loadedAt: new Date() };
  }

  PX.data = { load, getJSON, queryAll, queryAttachments, fieldsFor };
})();
