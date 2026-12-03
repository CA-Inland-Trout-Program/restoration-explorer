# data/

Static reference tables the site joins to live AGOL layers. Unlike the AGOL data (read live on
every page load), these are derived from outside datasets and **must be regenerated when project
areas are added, renamed or reshaped**.

## Project_Areas_Native_Fish_YYYYMMDD.csv

Watershed and native-fish context for each project area. Joined to Project Areas by `OBJECTID`
(view and source layer share OBJECTIDs), falling back to `Area_Name`. Point `config.context.url`
at the newest file.

| Column | Meaning |
|---|---|
| `Native_Salmonids` | Native salmonids PISCES maps in the area's subwatershed(s) (genera *Oncorhynchus*, *Salvelinus*, *Prosopium*, *Salmo*, *Thymallus*) |
| `Other_Special_Status_Fish` | Non-salmonid native fish with any CDFW/federal listing |
| `Listing_Status` | `Name (codes)` for every listed species; FT/FE federal, ST/SE state, FP fully protected, FSSC CDFW Fish Species of Special Concern |
| `All_Native_Fish_Count` | All native species PISCES maps in the subwatershed(s) |
| `Fish_Data_Note` | Why a list is empty (no native fish mapped in the HUC12, or no native salmonids) |
| `HUC12`, `HUC12_Name`, `HUC12_Pct_Of_Area` | Subwatershed(s) covering ≥5% of the area (dominant first), with share of area |
| `HUC10`, `HUC10_Name`, `HUC8`, `HUC8_Name` | Watershed hierarchy of the dominant subwatershed (site shows HUC8 as "Watershed") |

**Sources:** CDFW PISCES native fish ranges by HUC12 (`GIS Library/CA-Native-Fish/CA-Native-Fish.gpkg`,
tables `Species` and `Huc12`); USGS Watershed Boundary Dataset
(`hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer`, layers 4/5/6).

**Method (20261202):**
1. For each Project Areas polygon, query WBD HUC12 (layer 6) by intersection; estimate each HUC12's
   share of the area with a 40×40 point grid; keep HUC12s ≥5% plus the dominant one. Look up the HUC10
   and HUC8 at a point inside the dominant HUC12. (The WBD server's firewall rejects `IN (...)` where
   clauses, so use point/geometry queries, at most 2 requests at a time.)
2. Join the HUC12 codes to PISCES `Species` with `tools/native_fish_join.py`.
3. PISCES only contains HUC12s where it maps at least one native fish, so a HUC12 missing from the
   layer means "no native fish mapped" (typically fishless headwaters), not missing data.

**Caveat:** PISCES ranges are mapped by whole subwatershed and can be conservative (e.g. Kern River
Rainbow Trout is mapped in only 4 HUC12s). Treat `Native_Salmonids` as "what PISCES maps"; record
expert judgment separately (e.g. a hand-edited `Target_Species` field in AGOL).

**Never open and re-save this CSV in Excel**: it converts 12-digit HUC codes to scientific notation
(1.60501E+11) and destroys them. Use a text editor, QGIS, or import with HUC columns set to Text.

## Native trout links (js/species_data.js)

The "Native trout" tab links each Heritage Trout species to project areas whose `Native_Salmonids` (this table)
contains one of the species' `pisces` names. Because PISCES maps whole subwatersheds, add areas confirmed by TU
staff to that species' `alsoAreas` list rather than editing this CSV.
