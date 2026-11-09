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
      projectAreas: ['OBJECTID', 'Project_Name', 'Area_Name', 'Date_of_Construction', 'Area_Length_Miles'],
    },

    // Public-display filters. Records matching these never reach the page.
    excludeProjects: ['Ks tester'],          // test data present in the public view (QAQC item)
    excludeStructureTypes: ['Yes'],          // invalid domain value (QAQC item)
    showUnassignedStructures: false,         // structures with no Area_Name (2026 QAQC backlog)

    // Default map view (California inland trout range)
    initialView: { center: [37.3, -119.6], zoom: 6 },

    basemaps: [
      {
        name: 'Imagery + topo (USGS)',
        url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryTopo/MapServer/tile/{z}/{y}/{x}',
        attribution: 'USGS The National Map',
        maxNativeZoom: 16, maxZoom: 20,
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
    // Key_Structure coded value that marks a repeat-photo key structure
    keyStructureCode: 'Key Structure',

    // Max photos per zip download (the zip is built in the visitor's browser; ~0.8 MB per photo)
    zipMaxPhotos: 350,
  };
})();
