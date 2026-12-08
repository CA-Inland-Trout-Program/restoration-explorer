# CA Inland Trout Project Explorer: platform plan

*Nick Weber, Trout Unlimited CA Inland Trout · drafted 20261109 · living document*

## Purpose
A **public, no-login** website that shows partners, funders, agencies and the public what TU's
low-tech process-based restoration (LTPBR) work looks like on the ground: where the projects are,
what was built and when, and field photos of every structure, including key structures revisited
over the years. It is display-only: no editing. Internal project management gets a separate app.

## Requirements
| Requirement | How the prototype meets it |
|---|---|
| Public, no login | Reads Alec's **public, query-only view layers** anonymously. No tokens in the code. |
| Live AGOL backend | No copy of the data and no build step: every page load queries the views over the ArcGIS REST API. A Field Maps edit shows on the next refresh. Full load is about 0.5 s. |
| Overview of projects | Sidebar groups project areas under projects, with structure and photo counts and build years. Clicking a project, area or polygon zooms to it. |
| Great photo viewing | Photo grid plus full-screen viewer with metadata, keyboard/swipe navigation, and a **"this structure through time"** strip for key structures. |
| Easy download / drag | One-click download of the **original** file, renamed `YYYYMMDD_Area_Type_OID_ATTID.jpg`. Drag any photo to the desktop (Chrome/Edge). Zip download of up to 350 photos for an area or year. |
| Build stats over time | Dashboard: KPIs, structures per season by type, cumulative structures, each project area by season, and an area × season table. |
| Shareable | The URL carries the selection (e.g. `#view=photos&area=Brown`), so a link opens exactly that view. |
| Managed by Claude Code | Plain HTML/CSS/JS, one file per concern, config-driven, with a `CLAUDE.md` that sets the rules. |

## Platform decision
**Recommended: a lightweight static site (Leaflet + Chart.js, no framework, no build step) hosted on
GitHub Pages, reading AGOL public views directly. Keep Experience Builder for the internal app.**

| | Static site (Leaflet) **recommended** | Experience Builder Developer Edition (custom widgets) |
|---|---|---|
| Photo experience | Fully custom: viewer, drag, rename-on-download, zip, through-time | Limited by EB widgets; custom widgets possible but fight EB's layout system |
| Live AGOL data | Yes (REST) | Yes |
| Hosting | GitHub Pages: free, HTTPS, deploys on push | Needs its own web server/hosting after build; AGOL-hosted EB can't run custom widgets |
| Maintenance by Claude Code | Easy: small readable files, no toolchain | Hard: Node toolchain, React/TypeScript, ties to EB release versions (upgrades break widgets) |
| Load speed / mobile | Fast (~200 KB of libraries) | Heavy (full ArcGIS Maps SDK) |
| Editing, auth, Esri widgets | Not needed here | Strong, which is why EB suits the **internal** app |

Upgrade path if needed later: Leaflet can be swapped for the ArcGIS Maps SDK for JavaScript
inside the same app structure (3D, Esri vector basemaps, smart mapping) without changing the data layer.

## Data sources (prototype)
| Content | Service (public view) | Records |
|---|---|---|
| Project areas | `CA_Inland_Trout_Project_Areas_view_layer/FeatureServer/0` | 75 |
| As-built structures + photos | `CAIT_As_Built_Structures_2_view/FeatureServer/0` | 2,095 / 1,565 photos |
| Key structure visits + photos | `CAIT_As_Built_Structures_2_view/FeatureServer/1` | 391 / 412 photos |
| Field Fit Structure Specs (added 20261203) | `CAIT_Field_Fit_Structure_Specs_view/FeatureServer/0` | 550 needing construction / 779 completed |
| Repeat photo points (added 20261208) | `CAIT_Photo_Points_view_layer/FeatureServer/0` + table `/1` (Photos) | 297 points (62 without Area_Name, hidden) |
| Structure treatment distance (added 20261204) | `CAIT_Structure_Treatment_Distance_Public_view/FeatureServer/0` | 122 lines / 23.41 mi new channel treated (2020–2026) |

## Before going public: data and settings checks
Found while building the prototype (20261109). The site hides the first three with config filters,
but the source data should be fixed during the QAQC pass:
1. **Test data in the public view.** Project "Ks tester" / area "Blind shady house" (polygon + 3 structures).
2. **74 structures from 2026 have no Project_Name / Area_Name** (hidden on the site until the spatial refresh).
3. **Invalid value:** Structure_Type = "Yes" (1 record). Duplicate polygons for Eagle and Elephant Rock (Tule Meadows).
4. **Fields exposed by the public view:** Creator, Editor, Surveyed_By (staff usernames) are queryable by
   anyone. Hide them in the view's field settings; the site doesn't use them.
5. **Tribal lands:** confirm the Tule River Tribe is comfortable with Tule Meadows areas being public.
6. **Short caching on public views:** AGOL can cache anonymous query responses briefly. Check the
   "Cache control" setting on each public view item if edits need to appear within seconds.
7. **Spec view exposes Creator / Editor** (staff usernames). The site doesn't request them; hide them in the
   view's field settings. One "Needs Construction" spec has no Area_Name (shows as "Unassigned").
8. **Allowed origins:** if the org restricts CORS "allowed origins", add the site's domain.
9. **Photo points:** 62 points have no Area_Name (hidden until assigned); a TEST01 point and a "A Test Photo Point" photo
   row are in the public view; the view exposes Creator / Editor (not requested by the site).

## Roadmap
**Phase 1, prototype (done 20261109).** Project areas, as-built structures, key structure visits; map,
photos, build stats.

**Phase 2, polish and publish.**
- GitHub repo `nick4rivers/ca-inland-trout-restoration-explorer` (created 20261109), GitHub Pages at
  https://ca-inland-trout-program.github.io/restoration-explorer/ ; optional custom subdomain later.
- TU logo and partner logos, About content, photo-credit language, funder acknowledgements.
- Apply the data/settings checks above; a privacy-friendly visit counter if wanted.

**Phase 3, more layers** (each is a config entry plus a small module):
- ~~**Photo Points** (repeat photography)~~ done 20261208: sidebar "Photo points" tab, map layer with view-direction
  wedges, time-series viewer with a before/after wipe. Next: assign Area_Name to the 62 unassigned points (QAQC), and
  consider adding repeat photos to the Photos tab grid.
- Headcuts, Reach lines, Project complexes, Observation points.
- Monitoring summaries: stream temperature, NDVI/greenness trends, as data products mature.

**Miles of LTPBR treatment (added 20261204).** Linear miles of NEW channel treated by LTPBR structures each season
(maintenance excluded, so seasons sum): Build stats KPI, area × season miles table with CSV download, and a miles pill in
the area's LTPBR Implementation box. Next: draw the treatment lines on the map; a miles-per-season chart.

**Native trout (added 20261203).** Sidebar "Native trout" tab: cards and short reports for California's 11 Heritage Trout
(status, SOS II score, size, CA range) linked to the project areas where PISCES maps each fish. Next: confirm expert
links PISCES misses (`alsoAreas`; Warner Lakes Redband ↔ Dismal Swamp added 20261203), Mountain Whitefish art,
and a refresh when State of the Salmonids III is released (2027).

**Phase 4, storytelling and impact.**
- Project pages with a short narrative, key numbers, and best photos (curated with a "featured" flag in AGOL).
- Embeddable views for the TU website and partner sites.

**Performance as data grows.** Photos average ~0.8 MB and AGOL serves no thumbnails. The grid
lazy-loads 60 at a time, which works at today's scale. If it gets slow, add a small Python job (next to the
backup script) that writes thumbnails to a public store, keyed by attachment ID.

## How "live" works
```
Field Maps / Pro edit ──> hosted feature layer (source of truth)
                               │  (views share the same data)
                               ▼
                      public view layer (query-only, no login)
                               │  REST query on every page load
                               ▼
                    Project Explorer in the visitor's browser
```
No sync, export or rebuild step. If Alec changes which fields or records a view exposes, the site
follows automatically. If a **field is renamed or removed**, update `js/config.js`.
