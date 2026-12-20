import { categoryOf } from '../../core/models';

export interface HeatPoint {
  lat: number;
  lon: number;
  pm25: number;
}

// The heatmap is a continuous PM2.5 field computed from the city values
// (/overview, the same values as the markers):
// - between cities, the value is an inverse distance weighting (IDW): the
//   nearer a city, the more its value counts; on a city it is exactly its value;
// - the color is the US EPA category color of that value (as the markers);
// - the field keeps its opacity around each city, then fades out with the
//   distance to the nearest city, so places far from every station stay
//   uncolored instead of showing invented values.
// It is drawn once into an image that Leaflet stretches over the map
// (L.imageOverlay): zoom and pan are handled by Leaflet.

export const PLATEAU_KM = 200;   // full opacity up to this distance from a city
export const FADE_KM = 650;      // field fully transparent this far from any city
export const IDW_POWER = 2;      // values blend gradually from one city to the next
export const MAX_ALPHA = 0.6;    // the map stays readable under the field
const IMAGE_WIDTH = 900;         // px of the computed image (stretched by Leaflet)
const BLUR_PX = 12;              // softens the borders between categories

// e.g. colorFor(48.2) → [255, 126, 0], the orange of USG: exactly the color
// of the category, like the markers (a smooth gradient made yellow cities
// look green). The borders between categories are softened by a blur.
export function colorFor(pm25: number): [number, number, number] {
  return rgb(categoryOf(pm25).color);
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// distance in km, equirectangular approximation (precise enough under ~1000 km)
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const x = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const y = lat2 - lat1;
  return Math.sqrt(x * x + y * y) * 111.2;
}

// IDW value and distance to the nearest city at (lat, lon)
export function fieldAt(cities: HeatPoint[], lat: number, lon: number): { value: number; nearestKm: number } {
  let num = 0;
  let den = 0;
  let nearestKm = Infinity;
  for (const c of cities) {
    const d = distanceKm(lat, lon, c.lat, c.lon);
    if (d < 0.01) return { value: c.pm25, nearestKm: 0 };
    nearestKm = Math.min(nearestKm, d);
    const w = 1 / d ** IDW_POWER;
    num += w * c.pm25;
    den += w;
  }
  return { value: den ? num / den : 0, nearestKm };
}

// opacity: MAX_ALPHA up to PLATEAU_KM from a city, then a smoothstep down to 0 at FADE_KM
export function fadeAlpha(nearestKm: number): number {
  const t = Math.min(1, Math.max(0, (nearestKm - PLATEAU_KM) / (FADE_KM - PLATEAU_KM)));
  return MAX_ALPHA * (1 - t * t * (3 - 2 * t));
}

// Web Mercator y of a latitude, so the image rows follow the map projection
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const mercLat = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

export interface HeatImage {
  url: string; // PNG data URL
  bounds: [[number, number], [number, number]]; // [[south, west], [north, east]]
}

// Computes the heatmap image over the cities' area + FADE_KM.
// null without cities, or without canvas (tests in jsdom).
export function heatImage(cities: HeatPoint[]): HeatImage | null {
  if (cities.length === 0) return null;
  const padLat = FADE_KM / 111.2;
  const south = Math.max(-80, Math.min(...cities.map(c => c.lat)) - padLat);
  const north = Math.min(80, Math.max(...cities.map(c => c.lat)) + padLat);
  const padLon = padLat / Math.cos((Math.max(Math.abs(south), Math.abs(north)) * Math.PI) / 180);
  const west = Math.min(...cities.map(c => c.lon)) - padLon;
  const east = Math.max(...cities.map(c => c.lon)) + padLon;

  const yS = mercY(south);
  const yN = mercY(north);
  const xW = (west * Math.PI) / 180;
  const xE = (east * Math.PI) / 180;
  const width = IMAGE_WIDTH;
  const height = Math.max(1, Math.round((width * (yN - yS)) / (xE - xW)));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(width, height);

  for (let row = 0; row < height; row++) {
    const lat = mercLat(yN - ((row + 0.5) / height) * (yN - yS));
    for (let col = 0; col < width; col++) {
      const lon = west + ((col + 0.5) / width) * (east - west);
      const { value, nearestKm } = fieldAt(cities, lat, lon);
      const a = fadeAlpha(nearestKm);
      if (a <= 0) continue;
      const [r, g, b] = colorFor(value);
      const k = (row * width + col) * 4;
      img.data[k] = r;
      img.data[k + 1] = g;
      img.data[k + 2] = b;
      img.data[k + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  // blurred copy: soft transitions between categories (ignored where canvas
  // filters are not supported: the borders are then sharp)
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const octx = out.getContext('2d')!;
  octx.filter = `blur(${BLUR_PX}px)`;
  octx.drawImage(canvas, 0, 0);
  return { url: out.toDataURL(), bounds: [[south, west], [north, east]] };
}
