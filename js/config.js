/* CA Inland Trout Project Explorer — configuration.
 * Everything that is "ours" (service URLs, field names, colors, exclusions) lives here,
 * so adding a layer or renaming a field rarely means touching app logic.
 *
 * Data source: Alec's public, query-only VIEW layers on the trout AGOL org.
 * These are views of the live hosted layers, so edits in Field Maps / Pro appear on the
 * next page load. Never point this site at the editable parent layers.
 */
window.PX = window.PX || {};

(function () {
  const REST = 'https://services1.arcgis.com/754BERmVIq3RqSf8/arcgis/rest/services/';

  PX.config = {
    title: 'CA Inland Trout Project Explorer',

    services: {
      // CA_Inland_Trout_Project_Areas_view_layer (item fa32beaa0a434de58f15a7143baa4932)
      projectAreas: REST + 'CA_Inland_Trout_Project_Areas_view_layer/FeatureServer/0',
      // CAIT_As_Built_Structures_2_view (item 6a7e39d0a1114ddc935d29ae36c50075)
      structures: REST + 'CAIT_As_Built_Structures_2_view/FeatureServer/0',
      // Related table: Key_Structure_Visits (parentglobalid -> structures.globalid)
      visits: REST + 'CAIT_As_Built_Structures_2_view/FeatureServer/1',
    },

    // Fields requested from each layer (keep lean: fewer fields = faster loads).
    fields: {
      structures: [
        'objectid', 'globalid', 'Project_Name', 'Area_Name', 'Reach_Name', 'Date_Built',
        'Year_Built', 'Structure_Type', 'Structure_Comments', 'Structure_Length',
        'Structure_Width', 'Structure_Height', 'Key_Structure', 'Headcut_Treatment',
        'Aggradation_Structure', 'Structure_Mimics', 'Key_Structure_Photo_Description',
      ],
      visits: [
        'objectid', 'parentglobalid', 'Project_Name', 'Area_Name', 'Visit_Date',
        'Visit_Comments', 'Key_Structure_Year_Visit',
      ],
      // Date_of_Construction was removed from Project Areas in the 2026 QAQC; first-build date
      // now comes from the earliest Date_Built of the area's as-built structures.
      projectAreas: ['OBJECTID', 'Project_Name', 'Area_Name', 'Area_Length_Miles'],
    },

    // Public-display filters. Records matching these never reach the page.
    excludeProjects: ['Ks tester'],          // test data present in the public view (QAQC item)
    excludeStructureTypes: ['Yes'],          // invalid domain value (QAQC item)
    showUnassignedStructures: false,         // structures with no Area_Name (2026 QAQC backlog)

    // Map scale behaviour: zoomed out = clustered project-area markers; zoomed in = soft polygons + structures
    mapZoom: {
      areaMarkersMax: 11,   // project-area markers at this zoom and below
      polygonsMin: 10,      // project-area polygons from this zoom
      structuresMin: 12,    // individual structure points from this zoom
    },

    // Default map view (California inland trout range)
    initialView: { center: [37.3, -119.6], zoom: 6 },

    // First entry is the default. 'labels' (optional) draws a reference layer on top.
    // USGS 'USGSImageryTopo' stopped serving tiles in Dec 2026, so it was removed.
    basemaps: [
      {
        name: 'Imagery + labels (Esri)',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Esri, Maxar, Earthstar Geographics, and the GIS User Community',
        maxNativeZoom: 19, maxZoom: 20,
      },
      {
        name: 'Imagery (Esri)',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Esri, Maxar, Earthstar Geographics, and the GIS User Community',
        maxNativeZoom: 19, maxZoom: 20,
      },
      {
        name: 'Topo (USGS)',
        url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',
        attribution: 'USGS The National Map',
        maxNativeZoom: 16, maxZoom: 20,
      },
    ],

    // Structure symbology. Unlisted types fall back to 'default'.
    typeColors: {
      'BDA': '#2b83ba',
      'PALS': '#4dac26',
      'BDA PALS Hybrid': '#7b3294',
      'Debris Jam': '#a6611a',
      'Tree Felled': '#e6ab02',
      'Tree Felled and Stuffed': '#c98f00',
      'Log Structure': '#8c510a',
      'Cattle Deterrent': '#d01c8b',
      'Rock Structure': '#7f7f7f',
      'Coir Log': '#66a61e',
      'Sod Plugs': '#1b9e77',
      'Channel Fill': '#e66101',
      'default': '#9aa5b1',
    },

    // Photo downloads
    // ---- Project area context: watershed (USGS WBD) + native fish (CDFW PISCES) per project area.
    // Static reference table, regenerated when project areas change (see data/README.md).
    context: {
      url: 'data/Project_Areas_Native_Fish_20261202.csv',
    },

    // ---- Design layer: Field Fit Structure Specs (planned structures for crews and partners)
    // url: PUBLIC, query-only VIEW of item 5cb43d6778804df2a7e6010f8913ca3a (never the source layer).
    // Leave url empty to hide everything design-related.
    design: {
      url: '',
      // Field names in the spec layer. Set any you don't have to null.
      fields: {
        oid: 'objectid',
        project: 'Project_Name',
        area: 'Area_Name',
        reach: 'Reach_Name',
        type: 'Structure_Type',
        length: 'Structure_Length',
        width: 'Structure_Width',
        height: 'Structure_Height',
        notes: 'Structure_Comments',
        priority: null,        // e.g. 'Priority' or 'Phase' if the layer has one
        status: null,          // e.g. 'Status'; when null, "built" is worked out by matching (below)
      },
      // When a status field is set: values that mean the structure is built.
      builtValues: ['Built', 'Complete', 'Completed', 'Yes'],
      // When no status field: a spec counts as built if an as-built structure in the same project
      // area lies within this distance (one as-built per spec, nearest first).
      matchMeters: 15,
      matchSameType: false,    // true = the as-built must also have the same Structure_Type
    },

    // Key_Structure coded value marking a structure chosen for monitoring visits (AGOL field name)
    keyStructureCode: 'Key Structure',

    // Max photos per zip download (the zip is built in the visitor's browser; ~0.8 MB per photo)
    zipMaxPhotos: 350,
  };
})();
