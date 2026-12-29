import type { GeoPoint } from "../types/trace";

export const EARTH_RADIUS_M = 6371000;

export function haversineM(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h =
    s1 * s1 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function latLonToXY(
  lat: number,
  lon: number,
  refLat: number,
  refLon: number
): [number, number] {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const x = toRad(lon - refLon) * EARTH_RADIUS_M * Math.cos(toRad(refLat));
  const y = toRad(lat - refLat) * EARTH_RADIUS_M;
  return [x, y];
}

export function xyToLatLon(
  x: number,
  y: number,
  refLat: number,
  refLon: number
): [number, number] {
  const toDeg = (rad: number): number => (rad * 180) / Math.PI;
  const cosRef = Math.max(1e-6, Math.cos((refLat * Math.PI) / 180));
  return [
    refLat + toDeg(y / EARTH_RADIUS_M),
    refLon + toDeg(x / (EARTH_RADIUS_M * cosRef)),
  ];
}

function encodeSignedValue(value: number): string {
  let s = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (s >= 0x20) {
    out += String.fromCharCode((0x20 | (s & 0x1f)) + 63);
    s >>= 5;
  }
  out += String.fromCharCode(s + 63);
  return out;
}

export function encodePolyline(points: readonly GeoPoint[]): string {
  let out = "";
  let prevLat = 0;
  let prevLon = 0;
  for (const pt of points) {
    const latE5 = Math.round(pt.lat * 1e5);
    const lonE5 = Math.round(pt.lon * 1e5);
    out += encodeSignedValue(latE5 - prevLat);
    out += encodeSignedValue(lonE5 - prevLon);
    prevLat = latE5;
    prevLon = lonE5;
  }
  return out;
}

export function toGeoJson(
  points: readonly GeoPoint[],
  properties: Record<string, unknown> = {}
): string {
  const fc = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties,
        geometry: {
          type: "LineString",
          coordinates: points.map((p) => [
            Number(p.lon.toFixed(7)),
            Number(p.lat.toFixed(7)),
          ]),
        },
      },
    ],
  };
  return JSON.stringify(fc, null, 2);
}

export function toGpx(points: readonly GeoPoint[], name = "Trace Run"): string {
  const safeName = name
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Trace Web Companion" xmlns="http://www.topografix.com/GPX/1/1">',
    "  <trk>",
    `    <name>${safeName}</name>`,
    "    <trkseg>",
  ];
  for (const pt of points) {
    const iso = new Date(pt.ts * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
    lines.push(
      `      <trkpt lat="${pt.lat.toFixed(7)}" lon="${pt.lon.toFixed(7)}"><time>${iso}</time></trkpt>`
    );
  }
  lines.push("    </trkseg>", "  </trk>", "</gpx>");
  return lines.join("\n");
}
