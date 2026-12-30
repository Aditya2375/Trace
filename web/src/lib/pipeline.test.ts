import { describe, expect, it } from "vitest";
import { encodeTraceBin, generateDemoSession, parseTraceBin } from "./binParser";
import {
  buildCoachPayload,
  computeRunMetrics,
  filterStationaryDrift,
  generateLocalCoaching,
  rdpSimplify,
  rejectOutliers,
  runCleanupPipeline,
} from "./pipeline";
import { xyToLatLon } from "./polyline";
import { PUCK_SEQUENCE_MANIFEST } from "./frameManifest";
import { normalizePath, resolveRoute } from "./routing";
import { isValidEmail } from "./supabase";
import type { GeoPoint } from "../types/trace";

describe("Trace TypeScript pipeline", () => {
  it("roundtrips .bin binary format and verifies CRC-32", () => {
    const pts: GeoPoint[] = Array.from({ length: 8 }, (_, i) => ({
      ts: 1767000000 + i,
      lat: 37.7749 + i * 0.00002,
      lon: -122.4194 + i * 0.00001,
      moving: true,
    }));

    const buf = encodeTraceBin(pts, 7, 1);
    expect(buf.byteLength).toBe(16 + 8 * 12 + 8);

    const parsed = parseTraceBin(buf);
    expect(parsed.sessionId).toBe(7);
    expect(parsed.crcValid).toBe(true);
    expect(parsed.truncated).toBe(false);
    expect(parsed.points.length).toBe(8);
  });

  it("removes pothole spikes and keeps subsequent valid points", () => {
    const pts: GeoPoint[] = Array.from({ length: 10 }, (_, s) => {
      const [lat, lon] = xyToLatLon(s * 3.3, s === 5 ? 140 : 0, 37.7749, -122.4194);
      return { ts: 1767000000 + s, lat, lon, moving: true };
    });

    const { kept, removed } = rejectOutliers(pts, 9.5);
    expect(removed).toBe(1);
    expect(kept.length).toBe(9);
  });

  it("flags stationary drift and simplifies straight lines via RDP", () => {
    const pts: GeoPoint[] = [];
    for (let s = 0; s < 30; s++) {
      const x = s < 10 ? s * 3.5 : s < 20 ? 31.5 + (s % 2 === 0 ? 0.5 : -0.5) : (s - 11) * 3.5;
      const [lat, lon] = xyToLatLon(x, 0, 37.7749, -122.4194);
      pts.push({ ts: 1767000000 + s, lat, lon, moving: true });
    }
    const { flagged } = filterStationaryDrift(pts, 0.5, 5);
    expect(flagged).toBeGreaterThanOrEqual(6);

    const simplified = rdpSimplify(pts, 4.0);
    expect(simplified.length).toBeLessThan(pts.length);
  });

  it("runs full synthetic demo cleanup and produces coach JSON without lat/lon", () => {
    const session = generateDemoSession();
    expect(session.crcValid).toBe(true);

    const cleaned = runCleanupPipeline(session.points);
    expect(cleaned.outliersRemoved).toBe(3);
    expect(cleaned.stationaryPointsFlagged).toBeGreaterThanOrEqual(15);

    const metrics = computeRunMetrics(cleaned);
    expect(metrics.totalDistanceM).toBeGreaterThan(2950);
    expect(metrics.totalDistanceM).toBeLessThan(3450);
    expect(metrics.movingTimeS).toBeLessThan(metrics.elapsedTimeS);
    expect(metrics.encodedPolyline.length).toBeGreaterThan(10);

    const payload = buildCoachPayload(metrics);
    const json = JSON.stringify(payload);
    expect(json).not.toContain("lat");
    expect(json).not.toContain("lon");

    const advice = generateLocalCoaching(payload);
    expect(advice.adjustments.length).toBe(3);
  });

  it("validates waitlist email inputs", () => {
    expect(isValidEmail("runner@trace.run")).toBe(true);
    expect(isValidEmail("  alex+batch1@example.co.uk  ")).toBe(true);
    expect(isValidEmail("bad-email")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
  });

  it("resolves waitlist, live-demo, root redirect, and 404 routes", () => {
    expect(normalizePath("/live-demo/")).toBe("/live-demo");
    expect(normalizePath("/waitlist?ref=home#reserve")).toBe("/waitlist");
    expect(resolveRoute("/")).toBe("redirect-waitlist");
    expect(resolveRoute("/home")).toBe("redirect-waitlist");
    expect(resolveRoute("/index.html")).toBe("redirect-waitlist");
    expect(resolveRoute("/waitlist")).toBe("waitlist");
    expect(resolveRoute("/waitlist/")).toBe("waitlist");
    expect(resolveRoute("/live-demo")).toBe("live-demo");
    expect(resolveRoute("/live-demo/")).toBe("live-demo");
    expect(resolveRoute("/unknown-route")).toBe("not-found");
    expect(resolveRoute("/waitlist/extra")).toBe("not-found");
  });

  it("exposes 72 pre-rendered sequence frames with assembly and spin boundaries", () => {
    expect(PUCK_SEQUENCE_MANIFEST.totalFrames).toBe(72);
    expect(PUCK_SEQUENCE_MANIFEST.assemblyEndFrame).toBe(35);
    expect(PUCK_SEQUENCE_MANIFEST.spinStartFrame).toBe(36);
    expect(PUCK_SEQUENCE_MANIFEST.getFrameUrl(0)).toBe("/frames/sequence/frame-001.webp");
    expect(PUCK_SEQUENCE_MANIFEST.getFrameUrl(71)).toBe("/frames/sequence/frame-072.webp");
  });
});
