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

    // ---- Design layer: Field Fit Structure Specs (planned work for crews and partners)
    // CAIT_Field_Fit_Structure_Specs_view (item 40b6401a4f5c47959012a08296e8c66d): PUBLIC, query-only
    // VIEW of item 5cb43d6778804df2a7e6010f8913ca3a (never the source layer). Leave url empty to hide
    // everything design-related. Status comes from Spec_Completed: crews mark a spec Completed and map a
    // new as-built record, so the site does no spatial matching between specs and as-builts.
    design: {
      url: REST + 'CAIT_Field_Fit_Structure_Specs_view/FeatureServer/0',
      // Field names in the spec layer. Set any you don't have to null.
      fields: {
        oid: 'OBJECTID',
        project: 'Project_Name',
        area: 'Area_Name',
        reach: 'Reach_Name',
        specType: 'Spec_Type',              // New Structures, Structure Rebuild, Structure Maintenance, ...
        structureType: 'Structure_Types',   // BDA - Primary, PALS - Bank Attached, ...
        count: 'Number_Structures',         // structures covered by one spec (blank counts as 1)
        posts: 'Estimated_Posts',
        notes: 'Spec_Description',
        status: 'Spec_Completed',
        completionNotes: 'Completion_Description',
        dateSpecified: 'Date_Specified',
        dateCompleted: 'Date_Completed',
      },
      // Spec_Completed values shown on the site. Anything else (Irrelavent, Other, blank) is never shown.
      todoValue: 'Needs Construction',
      doneValue: 'Completed',
      showCompletedOnMap: false,   // completed specs start hidden; visitors turn them on in the layer control
      // Ring colours on the map and chart colours, by Spec_Type (order = order in charts and tables)
      specTypeColors: {
        'New Structures': '#1f78b4',
        'Structure Rebuild': '#e66101',
        'Structure Maintenance': '#d9a400',
        'Structure Enhancement': '#7b3294',
        'Other': '#7f7f7f',
        'default': '#9aa5b1',
      },
    },

    // ---- LTPBR treatment distance: linear channel newly treated by LTPBR structures each season
    // CAIT_Structure_Treatment_Distance_Public_view (item 573a0b43e7f2476b85cbb42800cbedc4): PUBLIC,
    // query-only VIEW. One line per stretch of NEW channel treated, by Year_First_Implemented; maintenance
    // of already-treated channel is not included, so miles sum across years. Length comes from
    // Length_Miles (true ground length); Shape__Length is Web Mercator and ~25% too long, never use it.
    // Leave url empty to hide the miles KPI, table and pills.
    treatment: {
      url: REST + 'CAIT_Structure_Treatment_Distance_Public_view/FeatureServer/0',
      fields: {
        oid: 'OBJECTID',
        project: 'Project_Name',
        area: 'Area_Name',
        year: 'Year_First_Implemented',
        miles: 'Length_Miles',
        km: 'Length_Kilometer',        // fallback when Length_Miles is blank
      },
    },

    // ---- Repeat photo points: fixed spots crews re-photograph over the years (same place, same direction)
    // CAIT_Photo_Points_view_layer: PUBLIC, query-only VIEW. Layer 0 = Photo Points (the point + its first
    // attached photo, shown as the card/baseline image). Table 1 = Photos (one row per repeat visit, related by
    // ParentID -> GlobalID, photos attached). The time-series viewer shows only the table's repeat photos.
    // Leave url empty to hide the tab, map layer and area box.
    photoPoints: {
      url: REST + 'CAIT_Photo_Points_view_layer/FeatureServer/0',
      photosUrl: REST + 'CAIT_Photo_Points_view_layer/FeatureServer/1',
      fields: {
        oid: 'OBJECTID', gid: 'GlobalID', name: 'Photo_Point_Name', number: 'Point_Number',
        description: 'Description', direction: 'Photo_Direction', project: 'Project_Name',
        area: 'Area_Name', reach: 'Reach_Name', lat: 'Latitude', lng: 'Longitude',
      },
      photoFields: {
        oid: 'OBJECTID', parent: 'ParentID', date: 'Photo_Date', comments: 'Photo_Comments',
        name: 'Photo_Name', status: 'Treatment_Status',   // Treatment_Status: Pre / Post
      },
      excludeNames: ['TEST01'],      // test points in the public view (QAQC item)
      showUnassigned: false,         // points with no Area_Name (62 on 20261208; QAQC backlog)
      color: '#f25c54',              // marker + view-direction cone
    },

    // Key_Structure coded value marking a structure chosen for monitoring visits (AGOL field name)
    keyStructureCode: 'Key Structure',

    // Max photos per zip download (the zip is built in the visitor's browser; ~0.8 MB per photo)
    zipMaxPhotos: 350,
  };
})();
