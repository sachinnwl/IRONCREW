import L from 'leaflet';

/**
 * 100% free, zero-API-key, zero-watermark raster tile providers verified live:
 * 1. OpenStreetMap Standard (primary — richest Indian street detail, styled cleanly for dark & light themes via CSS filters)
 * 2. Esri ArcGIS World Street Map (fallback 1 — reliable CDN, note {y}/{x} ordering)
 * 3. OSM Humanitarian / HOT (fallback 2 — independent European mirror)
 *
 * NOTE: CARTO basemaps (basemaps.cartocdn.com) were removed because CARTO now returns
 * HTTP 200 "API KEY REQUIRED" watermark images instead of real map tiles.
 */
const OSM_PRIMARY_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ARCGIS_FALLBACK_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const OSM_HOT_FALLBACK_URL =
  'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png';

export function isDocumentDark(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

/**
 * Attaches a truly free, zero-API-key tile layer with dark/light CSS styling and
 * automatic multi-provider fallback. Zero CARTO, zero watermarks, zero billing.
 */
export function attachFreeTileLayer(
  map: L.Map,
  dark: boolean,
): { cleanup: () => void } {
  let stage: 0 | 1 | 2 = 0;
  let errorCount = 0;

  const tileClassName = dark ? 'ic-osm-dark-tiles' : 'ic-osm-light-tiles';

  const makeLayer = (nextStage: 0 | 1 | 2): L.TileLayer => {
    if (nextStage === 0) {
      return L.tileLayer(OSM_PRIMARY_URL, {
        maxZoom: 19,
        className: tileClassName,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      });
    }
    if (nextStage === 1) {
      return L.tileLayer(ARCGIS_FALLBACK_URL, {
        maxZoom: 19,
        className: tileClassName,
        attribution:
          'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a> &amp; OSM',
      });
    }
    return L.tileLayer(OSM_HOT_FALLBACK_URL, {
      subdomains: 'abc',
      maxZoom: 19,
      className: tileClassName,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OSM</a> · HOT',
    });
  };

  let layer = makeLayer(0).addTo(map);

  const onTileError = () => {
    errorCount += 1;
    if (errorCount >= 3 && stage < 2) {
      errorCount = 0;
      stage = (stage + 1) as 0 | 1 | 2;
      layer.off('tileerror', onTileError);
      if (map.hasLayer(layer)) {
        map.removeLayer(layer);
      }
      layer = makeLayer(stage).addTo(map);
      layer.on('tileerror', onTileError);
    }
  };

  layer.on('tileerror', onTileError);

  return {
    cleanup: () => {
      layer.off('tileerror', onTileError);
      if (map.hasLayer(layer)) {
        map.removeLayer(layer);
      }
    },
  };
}

export function createGymPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ic-leaflet-icon',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `
      <div style="
        width:36px;height:36px;border-radius:9999px;
        background:#00CC8E;border:2.5px solid #ffffff;
        box-shadow:0 6px 20px rgba(0,229,160,0.45),0 2px 6px rgba(0,0,0,0.35);
        display:flex;align-items:center;justify-content:center;color:#06150F;
      ">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
          <circle cx="12" cy="10" r="3"/>
        </svg>
      </div>
    `,
  });
}

export function createUserBlueDotIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ic-leaflet-icon',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    html: `
      <div style="
        width:16px;height:16px;border-radius:9999px;
        background:#0EA5E9;border:2.5px solid #ffffff;
        box-shadow:0 2px 10px rgba(14,165,233,0.55);
      "></div>
    `,
  });
}

export function createStartPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ic-leaflet-icon',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `
      <div style="
        width:22px;height:22px;border-radius:9999px;
        background:#11131C;border:2.5px solid #ffffff;
        box-shadow:0 3px 10px rgba(0,0,0,0.45);
        display:flex;align-items:center;justify-content:center;
      ">
        <div style="width:7px;height:7px;border-radius:9999px;background:#00E5A0;"></div>
      </div>
    `,
  });
}

export function createRunnerPulseIcon(active: boolean): L.DivIcon {
  return L.divIcon({
    className: 'ic-leaflet-icon',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `
      <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        ${
          active
            ? '<span class="ic-map-pulse-ring"></span>'
            : ''
        }
        <span style="
          position:relative;width:15px;height:15px;border-radius:9999px;
          background:#00E5A0;border:2.5px solid #ffffff;
          box-shadow:0 0 14px rgba(0,229,160,0.75);
        "></span>
      </div>
    `,
  });
}
