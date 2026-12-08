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
   reflect AGOL on every page load. Exception: `data/` holds static reference tables derived from
   outside datasets (PISCES, WBD), which are regenerated when project areas change (see `data/README.md`).
3. **No build step.** Plain HTML/CSS/JS with classic `<script>` tags (no ES modules, bundlers or
   frameworks), so `index.html` runs straight from GitHub Pages or a double-click. Libraries come from
   cdnjs with pinned versions.
4. **Config first.** Service URLs, field names, colors, exclusions and limits live in `js/config.js`.
   New layers start as a config entry.
5. **Public-safety filters.** Test data and invalid records are filtered in `config.js`
   (`excludeProjects`, `excludeStructureTypes`, `showUnassignedStructures`). Fix the source data during
   QAQC rather than piling up filters; remove a filter once the data is clean.
6. **Wording.** Never show "Key Structure" in the interface. Repeat visits are **"Monitoring visits"**;
   a structure that has them is a "monitored structure". (AGOL field/table names such as `Key_Structure`
   stay as they are in config.)
6a. **Don't expose staff identity.** Don't display Creator, Editor, Surveyed_By, Visited_By or similar fields.
7. Ask Nick before adding any third-party service (analytics, hosting, fonts beyond Google Fonts).

## Layout
```
index.html        page shell (header with TU logo + back button, filter bar, map/photos/stats views, lightbox, about)
img/              TU_logo_white.svg (header logo), TU_lockup_every_river.png (About page; from Nick's square-stacked-right-blue logo)
img/icons/        favicons (light + _dark variants), apple_touch_icon; site.webmanifest points at the 192/512 PNGs
img/social_preview.png  1200x630 link-preview image (og:image, absolute URL in index.html)
img/fish/         native trout artwork (transparent WebP, 1000 px wide, cropped from Nick's PNGs; Lahontan has Stream + Lake forms)
css/styles.css    all styles (TU navy/river palette; responsive at 1000px and 800px)
js/config.js      services, fields, filters, basemaps, symbology, limits
js/util.js        formatting, file naming, small helpers
js/data.js        REST queries (paging, attachments via POST), normalization, photo linking
js/map.js         Leaflet map: clustered project-area markers (zoomed out), soft-edged area polygons + structure
                  points (zoomed in; thresholds in config.mapZoom), area hover cards, legend, popups
js/photos.js      photo grid, lightbox, downloads (single + zip), drag-to-desktop
js/stats.js       Chart.js dashboard + area × season table
js/treatment.js   LTPBR treatment distance: miles of new channel treated (Build stats KPI, area × season miles table + CSV, area pill)
js/design.js      Field Fit Structure Specs: load + status, Build stats "Structure designs" panel, CSV/GPX crew downloads
js/context.js     project-area context table (watershed + native fish): sidebar card line and area detail panel
js/species_data.js content for California's 11 Heritage Trout (names, status, SOS II score, size, range, PISCES names, alsoAreas)
js/species.js     sidebar "Native trout" tab: species cards, species report, species → project area links
js/photopoints.js sidebar "Photo points" tab: repeat photo point cards + detail, full-screen time-series viewer (timeline, before/after wipe)
data/             static reference tables + README (how each was made, how to regenerate)
tools/            scripts that build the data/ tables
js/app.js         shared filter state, sidebar, tabs, URL hash, startup
PLAN.md           platform plan and roadmap
```
Script order in `index.html` matters: config → util → data → map → photos → stats → treatment → design → context → species_data → species → photopoints → app.

## Conventions
- Data and script files use underscores; dates in file names are 8-digit `YYYYMMDD`, no separators.
- Downloaded photos are named `YYYYMMDD_Area_Type_OID_ATTID.jpg` (see `PX.util.photoFileName`).
- `queryAttachments` and any request with an `objectIds` list must use POST (long GETs return 404).
- **Bump `?v=YYYYMMDD` (add a letter for a second release that day) on every CSS/JS tag in `index.html` with each release.** GitHub Pages lets
  browsers cache files for 10 minutes; without a new version, visitors (and testers) get old code.
- **Schemas change during QAQC.** `PX.data.fieldsFor` asks AGOL only for fields a layer still has and
  logs skipped names to the console. Never hard-require a field (one missing name fails the whole query;
  `Date_of_Construction` being dropped from Project Areas took the site down on 20261202).
- Display images through `PX.util.sized(url, w)` (AGOL resizes attachments with `?w=`); downloads,
  drag-to-desktop and "Open full size" use the original attachment URL.
- Project area cover images = the first image attached to each Project Areas feature (change it in AGOL).
- Design specs: `config.design.url` must be a public, non-editable VIEW (`CAIT_Field_Fit_Structure_Specs_view`).
  Status comes from `Spec_Completed`: only "Needs Construction" and "Completed" are shown (other values never
  reach the page). No spatial matching with as-builts: crews mark a spec Completed and map a new as-built.
  The map shows "Specs: needs construction" by default; "Specs: completed" is off until turned on in the layer
  control. Specs follow the project/area filters only (their structure types differ from as-built types).
  Rings and charts are coloured by `Spec_Type` (`design.specTypeColors`).
- **Quick layer switches** (upper left of the map, `initQuick`/`addQuick` in map.js): small text pills "Structures", "Designs"
  (needs construction only) and "Photo Points", no counts. They toggle the same layers as the layer control, so both stay in step.
- Treatment distance: `config.treatment.url` is the public VIEW `CAIT_Structure_Treatment_Distance_Public_view`.
  Each line is NEW channel treated in `Year_First_Implemented` (maintenance is never in the layer), so miles sum
  across seasons. Use `Length_Miles` (fallback `Length_Kilometer`); never `Shape__Length` (Web Mercator, ~25% long).
  Miles follow project/area/year filters, never the structure-type filter. Interface wording: "miles of LTPBR treatment".
- Area detail boxes, in this order: "Project Area Attributes" (watershed + fish), "LTPBR Implementation" (as-builts),
  "Structure Designs" / "New structure design and maintenance specifications" (specs), "Repeat Photo Points".
  Summary values are coloured pills (`.pill` classes in styles.css).
- Main view tabs: "Map", "LTPBR Photos" (as-built structure photos), "Build stats".
- Interface names: HUC8 = "Watershed", HUC12 = "Subwatershed". Sidebar cards show the dominant
  subwatershed + native salmonids; the area detail shows the full watershed and fish context.
- Never open/re-save the data CSVs in Excel (it turns 12-digit HUC codes into 1.6E+11).
- Project areas are approximate extents: draw them with the soft blurred outline (`.px-area` + SVG filter
  `#px-soft` in index.html), never a crisp line. Many areas are monitoring-only: show structure stats on
  a card only when structures exist, and don't label areas "planned" (a restoration-status field may come later).
- Hierarchy: Project_Name → Area_Name (project area / meadow) → Reach_Name. Project_Areas is the
  authority for names.
- **Native trout tab** (sidebar tabs "Project areas" | "Native trout"; `#fish=<id>` opens a species report).
  Species text lives only in `js/species_data.js`; keep it short (name, scientific name, status, SOS II score,
  size, CA range, one-line risk) and check status facts against CDFW/USFWS before changing them. A species is
  linked to a project area when its `pisces` name appears in the area's `Native_Salmonids` (PISCES, by HUC12);
  add expert-confirmed areas to `alsoAreas`. Those areas are highlighted orange on the map while the report is open.
  Choosing an area anywhere switches the sidebar back to Project areas. Mountain Whitefish has no card (no artwork).
- **Photo points tab** (third sidebar tab; `#pp=<OBJECTID>` opens a point). `config.photoPoints` reads the public VIEW
  `CAIT_Photo_Points_view_layer`: layer 0 = points (first attachment = card/baseline photo), table 1 = Photos (repeat visits,
  `ParentID` → `GlobalID`, `Treatment_Status` Pre/Post). The time-series viewer shows only the table's repeat photos, never
  the parent photo. Loaded in the background after the main data, so the map is usable first. Points follow the project/area
  filters only, and the tab stays open when those filters change (unlike Native trout). Project names come from Project Areas
  by `Area_Name`. Map layer is off until turned on ("Photo points" quick switch, layer control, tab switch, or opening the tab /
  choosing a point). Marker wedge = `Photo_Direction`; hollow marker = no repeat photos yet. Downloads are named
  `YYYYMMDD_Area_Photo_Point_<Number>_ATTID.jpg` (`p.fileName`). Points with no Area_Name and `excludeNames` are hidden.
  Photo point cards show the start of `Description` (`DESC_CHARS`, word-boundary cut, full text on hover); search covers it too.
  The viewer has no side panel: date, status, notes and downloads (or the Left/Right pickers in Before / after) sit in a
  small translucent rounded panel floating over the lower-left of the photo (`.ppv-info`).

## Testing checklist (run after every change)
Test on the live site after pushing (or open `index.html` locally), and check:
1. Loads with no console errors; the "Live from ArcGIS Online" stamp appears.
2. Map: project-area clusters at state scale, structures only when zoomed in; hover card on areas;
   clicking a card, marker or polygon zooms in, highlights it, and scrolls the sidebar to its details.
3. Popup → "View photos" opens the lightbox; arrows/keyboard work; "through time" strip appears for key structures.
4. Download original saves a renamed JPG; dragging a photo to the desktop saves it (Chrome/Edge).
5. Photos tab: filters apply; zip enables at ≤ `zipMaxPhotos`.
6. Build stats: KPIs and four panels render; clicking an area in the table selects it.
6a. Build stats → "miles of LTPBR treatment" KPI matches the miles table total; the miles table renders, area links
    select the area, Download CSV saves `CAIT_LTPBR_Treatment_Miles_..._YYYYMMDD.csv`; an area's details show a miles pill.
6b. Build stats → switch to "Structure designs: needs construction" (when `design.url` is set; `#show=needs`): KPIs, both charts, area × spec type table, list,
    CSV and GPX download; spec rings on the map, completed specs off until toggled in the layer control.
6c. Basemap tiles actually load (tile services do get retired).
6d. Area cards show subwatershed + salmonids; clicking an area shows pill boxes in order: Project Area Attributes
    (watershed + native fish), LTPBR Implementation, Structure Designs (unbuilt specs), Repeat Photo Points.
6e. Native trout tab: 11 cards in three groups; a card opens its report (‹ › step through species, ✕ returns to the list);
    Lahontan Stream/Lake toggle swaps the art; area chips open the area; the map fits and highlights the species' areas;
    salmonid pills in an area's details open the species report; `#fish=california-golden` deep-links.
6f. Photo points tab: cards show the parent photo, name, number, direction, photo count + years, pre/post tags; the map
    "Photo points" button and the tab switch toggle the layer; a card or marker zooms to the point and opens its detail;
    the viewer steps by arrows/keys/scrubber/thumbnails, Before / after wipes between two dates, Download original renames;
    an area's details show a Repeat Photo Points box; `#pp=<OBJECTID>` deep-links.
7. Mobile width (< 800px): ☰ opens the sidebar, the lightbox stacks vertically.
8. Copy the URL with a selection, open it in a new tab, and confirm the same view appears.

## Deploy
Repo: https://github.com/nick4rivers/ca-inland-trout-restoration-explorer
Live site: https://ca-inland-trout-program.github.io/restoration-explorer/
GitHub Pages deploys from the `main` branch root on every push. Commit and push only when Nick asks.
Nick commits and pushes from GitHub Desktop on his Mac (the Claude Team account has no GitHub connector);
Claude edits the clone in his connected folder.
