import L from 'leaflet';

const CARTO_DARK_URL =
  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const CARTO_LIGHT_URL =
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const OSM_FALLBACK_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function isDocumentDark(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

/**
 * Attaches a 100% free, zero-API-key tile layer (CARTO Dark Matter in Obsidian Dark,
 * CARTO Voyager in Porcelain Light) with automatic fallback to OpenStreetMap if a
 * tile endpoint fails to respond.
 */
export function attachFreeTileLayer(
  map: L.Map,
  dark: boolean,
): { cleanup: () => void } {
  let fellBack = false;
  let errorCount = 0;

  let layer = L.tileLayer(dark ? CARTO_DARK_URL : CARTO_LIGHT_URL, {
    subdomains: 'abcd',
    maxZoom: 20,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OSM</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
  }).addTo(map);

  const onTileError = () => {
    errorCount += 1;
    if (!fellBack && errorCount >= 3) {
      fellBack = true;
      map.removeLayer(layer);
      layer = L.tileLayer(OSM_FALLBACK_URL, {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      }).addTo(map);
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
