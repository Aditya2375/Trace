import type { GeoPoint, ParsedBinSession } from "../types/trace";
import { xyToLatLon } from "./polyline";

const TRACE_EOF_MAGIC = 0x454f4654;

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function parseTraceBin(buffer: ArrayBuffer): ParsedBinSession {
  if (buffer.byteLength < 16) {
    throw new Error(`File shorter than 16-byte TRCE header (${buffer.byteLength} B).`);
  }

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== "TRCE") {
    throw new Error(`Invalid Trace magic header: "${magic}"`);
  }

  const version = view.getUint8(4);
  if (version !== 1) {
    throw new Error(`Unsupported Trace binary version: ${version}`);
  }

  const sampleFormat = view.getUint8(5);
  const recSize = sampleFormat === 2 ? 14 : 12;
  const sampleIntervalS = view.getUint16(6, true);
  const sessionId = view.getUint32(8, true);
  const startTimestamp = view.getUint32(12, true);

  let payloadEnd = buffer.byteLength;
  let hasFooter = false;
  let crc32Expected: number | null = null;

  if (buffer.byteLength >= 24 && view.getUint32(buffer.byteLength - 8, true) === TRACE_EOF_MAGIC) {
    hasFooter = true;
    crc32Expected = view.getUint32(buffer.byteLength - 4, true);
    payloadEnd = buffer.byteLength - 8;
  }

  const payloadLen = payloadEnd - 16;
  const alignedEnd = payloadEnd - (payloadLen % recSize);
  const crc32Actual = crc32(bytes.subarray(0, alignedEnd));
  const crcValid = hasFooter && crc32Expected === crc32Actual;

  const points: GeoPoint[] = [];
  for (let off = 16; off + recSize <= alignedEnd; off += recSize) {
    points.push({
      ts: view.getUint32(off, true),
      lat: view.getInt32(off + 4, true) / 1e7,
      lon: view.getInt32(off + 8, true) / 1e7,
      moving: true,
    });
  }

  return {
    sessionId,
    version,
    sampleFormat,
    sampleIntervalS,
    startTimestamp,
    points,
    crc32Expected,
    crc32Actual,
    crcValid,
    truncated: !hasFooter,
    byteLength: buffer.byteLength,
  };
}

export function encodeTraceBin(
  points: readonly GeoPoint[],
  sessionId = 1,
  sampleIntervalS = 1
): ArrayBuffer {
  const payloadLen = points.length * 12;
  const totalLen = 16 + payloadLen + 8;
  const buf = new ArrayBuffer(totalLen);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  bytes[0] = "T".charCodeAt(0);
  bytes[1] = "R".charCodeAt(0);
  bytes[2] = "C".charCodeAt(0);
  bytes[3] = "E".charCodeAt(0);
  view.setUint8(4, 1);
  view.setUint8(5, 1);
  view.setUint16(6, sampleIntervalS, true);
  view.setUint32(8, sessionId, true);
  view.setUint32(12, points.length > 0 ? points[0].ts : 0, true);

  let off = 16;
  for (const pt of points) {
    view.setUint32(off, pt.ts >>> 0, true);
    view.setInt32(off + 4, Math.round(pt.lat * 1e7), true);
    view.setInt32(off + 8, Math.round(pt.lon * 1e7), true);
    off += 12;
  }

  const checksum = crc32(bytes.subarray(0, 16 + payloadLen));
  view.setUint32(off, TRACE_EOF_MAGIC, true);
  view.setUint32(off + 4, checksum, true);
  return buf;
}

export function generateDemoSession(): ParsedBinSession {
  const startLat = 37.7749;
  const startLon = -122.4194;
  const totalSec = 960;
  const speed = 3.33;
  let x = 0;
  let y = 0;
  let ex = 0;
  let ey = 0;
  let heading = 0.35;
  let ts = 1767000000;
  const pts: GeoPoint[] = [];

  let seed = 42;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };

  for (let s = 0; s < totalSec; s++) {
    if (s === 240 || s === 480 || s === 720) {
      heading += Math.PI / 2;
    }
    x += speed * Math.cos(heading);
    y += speed * Math.sin(heading);

    // 25s stationary traffic-light pause at midpoint
    if (s === 480) {
      for (let p = 0; p < 25; p++) {
        ex = 0.7 * ex + rand() * 1.4;
        ey = 0.7 * ey + rand() * 1.4;
        const [lat, lon] = xyToLatLon(x + ex, y + ey, startLat, startLon);
        pts.push({ ts: ts++, lat, lon, moving: true });
      }
    }

    ex = 0.75 * ex + rand() * 1.9;
    ey = 0.75 * ey + rand() * 1.9;
    let jx = x + ex;
    let jy = y + ey;
    if (s === 240 || s === 480 || s === 720) {
      jx += s % 480 === 0 ? 75 : -75;
      jy -= 65;
    }

    const [lat, lon] = xyToLatLon(jx, jy, startLat, startLon);
    pts.push({ ts: ts++, lat, lon, moving: true });
  }

  return parseTraceBin(encodeTraceBin(pts, 1, 1));
}
