# CA Inland Trout Project Explorer: Claude Code instructions

## What this is
Public, no-login website showing Trout Unlimited CA Inland Trout's low-tech process-based restoration
(LTPBR) projects: map, as-built structures, field photos, build statistics. Display only.
Owner: Nick Weber (TU). Data: Alec's public view layers on the "trout" AGOL org.
See `PLAN.md` for goals, the platform decision and the roadmap. Keep `PLAN.md` current when scope changes.

## Ground rules
1. **Public views only.** Read only from the public, query-only *view* layers in `js/config.js`.
   Never point the site at editable parent layers, never add tokens, API keys or credentials, and
   never add code that writes to AGOL.
2. **Live data, no copies.** Don't bundle, export or cache AGOL data into the repo. The site must
   reflect AGOL on every page load.
3. **No build step.** Plain HTML/CSS/JS with classic `<script>` tags (no ES modules, bundlers or
   frameworks), so `index.html` runs straight from GitHub Pages or a double-click. Libraries come from
   cdnjs with pinned versions.
4. **Config first.** Service URLs, field names, colors, exclusions and limits live in `js/config.js`.
   New layers start as a config entry.
5. **Public-safety filters.** Test data and invalid records are filtered in `config.js`
   (`excludeProjects`, `excludeStructureTypes`, `showUnassignedStructures`). Fix the source data during
   QAQC rather than piling up filters; remove a filter once the data is clean.
6. **Don't expose staff identity.** Don't display Creator, Editor, Surveyed_By, Visited_By or similar fields.
7. Ask Nick before adding any third-party service (analytics, hosting, fonts beyond Google Fonts).

## Layout
```
index.html        page shell (header, filter bar, map/photos/stats views, lightbox, about)
css/styles.css    all styles (TU navy/river palette; responsive at 1000px and 800px)
js/config.js      services, fields, filters, basemaps, symbology, limits
js/util.js        formatting, file naming, small helpers
js/data.js        REST queries (paging, attachments via POST), normalization, photo linking
js/map.js         Leaflet map, area polygons, clustered structure markers, legend, popups
js/photos.js      photo grid, lightbox, downloads (single + zip), drag-to-desktop
js/stats.js       Chart.js dashboard + area × season table
js/app.js         shared filter state, sidebar, tabs, URL hash, startup
PLAN.md           platform plan and roadmap
```
Script order in `index.html` matters: config → util → data → map → photos → stats → app.

## Conventions
- Data and script files use underscores; dates in file names are 8-digit `YYYYMMDD`, no separators.
- Downloaded photos are named `YYYYMMDD_Area_Type_OID_ATTID.jpg` (see `PX.util.photoFileName`).
- `queryAttachments` and any request with an `objectIds` list must use POST (long GETs return 404).
- Hierarchy: Project_Name → Area_Name (project area / meadow) → Reach_Name. Project_Areas is the
  authority for names.

## Testing checklist (run after every change)
Open `index.html` in a browser (double-click works) and check:
1. Loads with no console errors; the "Live from ArcGIS Online" stamp appears.
2. Map: clusters at state scale; clicking an area card or polygon zooms to it and highlights it.
3. Popup → "View photos" opens the lightbox; arrows/keyboard work; "through time" strip appears for key structures.
4. Download original saves a renamed JPG; dragging a photo to the desktop saves it (Chrome/Edge).
5. Photos tab: filters apply; zip enables at ≤ `zipMaxPhotos`.
6. Build stats: KPIs and four panels render; clicking an area in the table selects it.
7. Mobile width (< 800px): ☰ opens the sidebar, the lightbox stacks vertically.
8. Copy the URL with a selection, open it in a new tab, and confirm the same view appears.

## Deploy
Repo: https://github.com/nick4rivers/ca-inland-trout-restoration-explorer
Live site: https://nick4rivers.github.io/ca-inland-trout-restoration-explorer/
GitHub Pages deploys from the `main` branch root on every push. Commit and push only when Nick asks.
