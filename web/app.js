// Client-side Trace `.bin` parser, Strava-style cleanup pipeline, and canvas inspector.

const EARTH_R = 6371000;

function haversineM(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * EARTH_R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

function latLonToXY(lat, lon, refLat, refLon) {
  const toRad = (d) => (d * Math.PI) / 180;
  return [
    toRad(lon - refLon) * EARTH_R * Math.cos(toRad(refLat)),
    toRad(lat - refLat) * EARTH_R,
  ];
}

function xyToLatLon(x, y, refLat, refLon) {
  const toDeg = (r) => (r * 180) / Math.PI;
  const cosRef = Math.max(1e-6, Math.cos((refLat * Math.PI) / 180));
  return [
    refLat + toDeg(y / EARTH_R),
    refLon + toDeg(x / (EARTH_R * cosRef)),
  ];
}

function parseTraceBin(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 16) throw new Error("File shorter than 16-byte TRCE header");
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== "TRCE") throw new Error("Invalid Trace magic header");

  const sampleFmt = view.getUint8(5);
  const recSize = sampleFmt === 2 ? 14 : 12;
  let end = buffer.byteLength;
  if (end >= 24 && view.getUint32(end - 8, true) === 0x454f4654) {
    end -= 8;
  }

  const points = [];
  for (let off = 16; off + recSize <= end; off += recSize) {
    points.push({
      ts: view.getUint32(off, true),
      lat: view.getInt32(off + 4, true) / 1e7,
      lon: view.getInt32(off + 8, true) / 1e7,
      moving: true,
    });
  }
  return points;
}

function generateDemoPoints() {
  const startLat = 37.7749;
  const startLon = -122.4194;
  const totalSec = 960;
  const speed = 3.33;
  let x = 0, y = 0, ex = 0, ey = 0, heading = 0.35, ts = 1767000000;
  const pts = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };

  for (let s = 0; s < totalSec; s++) {
    if (s === 240 || s === 480 || s === 720) heading += Math.PI / 2;
    x += speed * Math.cos(heading);
    y += speed * Math.sin(heading);

    if (s === 480) {
      for (let p = 0; p < 25; p++) {
        ex = 0.7 * ex + rand() * 1.4;
        ey = 0.7 * ey + rand() * 1.4;
        const [lat, lon] = xyToLatLon(x + ex, y + ey, startLat, startLon);
        pts.push({ ts: ts++, lat, lon, moving: true });
      }
    }

    ex = 0.75 * ex + rand() * 2.0;
    ey = 0.75 * ey + rand() * 2.0;
    let jx = x + ex, jy = y + ey;
    if (s === 240 || s === 480 || s === 720) {
      jx += s % 480 === 0 ? 75 : -75;
      jy -= 65;
    }
    const [lat, lon] = xyToLatLon(jx, jy, startLat, startLon);
    pts.push({ ts: ts++, lat, lon, moving: true });
  }
  return pts;
}

function runPipeline(raw) {
  // 1. Outlier rejection (> 9.5 m/s)
  const noOutliers = raw.length ? [raw[0]] : [];
  let outliersDropped = 0;
  for (let i = 1; i < raw.length; i++) {
    const prev = noOutliers[noOutliers.length - 1];
    const dt = raw[i].ts - prev.ts;
    if (dt <= 0 || haversineM(prev, raw[i]) / dt > 9.5) {
      outliersDropped++;
    } else {
      noOutliers.push({ ...raw[i] });
    }
  }

  // 2. Stationary drift dead-zone (< 0.5 m/s over 5s window)
  const movingFlags = noOutliers.map(() => true);
  for (let i = 0; i < noOutliers.length; i++) {
    const lo = Math.max(0, i - 2);
    const hi = Math.min(noOutliers.length - 1, i + 2);
    const dt = noOutliers[hi].ts - noOutliers[lo].ts;
    if (dt > 0 && haversineM(noOutliers[lo], noOutliers[hi]) / dt < 0.5) {
      movingFlags[i] = false;
    }
  }

  let anchor = noOutliers[0];
  let stationaryFlagged = 0;
  const driftFiltered = noOutliers.map((pt, i) => {
    if (movingFlags[i]) {
      anchor = pt;
      return { ...pt, moving: true };
    }
    stationaryFlagged++;
    return { ts: pt.ts, lat: anchor.lat, lon: anchor.lon, moving: false };
  });

  // 3. Moving-average / exponential smoothing
  const smoothed = driftFiltered.map((pt, i, arr) => {
    if (!pt.moving || i === 0 || i === arr.length - 1) return pt;
    const prev = arr[i - 1], next = arr[i + 1];
    return {
      ...pt,
      lat: (prev.lat + pt.lat + next.lat) / 3,
      lon: (prev.lon + pt.lon + next.lon) / 3,
    };
  });

  // 4. Ramer-Douglas-Peucker simplification (4m tolerance)
  const simplified = rdp(smoothed, 4.0);
  return { raw, noOutliers, driftFiltered, smoothed, simplified, outliersDropped, stationaryFlagged };
}

function rdp(pts, tolM) {
  if (pts.length <= 2) return pts;
  const ref = pts[0];
  const xy = pts.map((p) => latLonToXY(p.lat, p.lon, ref.lat, ref.lon));
  const keep = new Array(pts.length).fill(false);
  keep[0] = true;
  keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    if (e - s <= 1) continue;
    let maxD = -1, maxI = -1;
    const [ax, ay] = xy[s], [bx, by] = xy[e];
    const dx = bx - ax, dy = by - ay, lenSq = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = xy[i];
      const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) { maxD = d; maxI = i; }
    }
    if (maxD > tolM && maxI !== -1) {
      keep[maxI] = true;
      stack.push([s, maxI], [maxI, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function encodePolyline(pts) {
  let out = "", pLat = 0, pLon = 0;
  const enc = (v) => {
    let s = v < 0 ? ~(v << 1) : v << 1;
    let res = "";
    while (s >= 0x20) { res += String.fromCharCode((0x20 | (s & 0x1f)) + 63); s >>= 5; }
    return res + String.fromCharCode(s + 63);
  };
  for (const p of pts) {
    const latE5 = Math.round(p.lat * 1e5);
    const lonE5 = Math.round(p.lon * 1e5);
    out += enc(latE5 - pLat) + enc(lonE5 - pLon);
    pLat = latE5; pLon = lonE5;
  }
  return out;
}

function fmtPace(sPerKm) {
  if (!sPerKm || !isFinite(sPerKm)) return "0:00/km";
  const m = Math.floor(sPerKm / 60);
  const s = Math.round(sPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")}/km`;
}

function fmtDur(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

let currentResult = null;

function render() {
  if (!currentResult) return;
  const { raw, smoothed, simplified, outliersDropped, stationaryFlagged } = currentResult;

  // Compute metrics on smoothed track
  let distM = 0, movingS = 0;
  const splits = [];
  let spDist = 0, spTime = 0, kmIdx = 1;
  for (let i = 1; i < smoothed.length; i++) {
    const d = haversineM(smoothed[i - 1], smoothed[i]);
    const dt = Math.max(0, smoothed[i].ts - smoothed[i - 1].ts);
    const mDt = (smoothed[i - 1].moving || smoothed[i].moving) ? dt : 0;
    distM += d; movingS += mDt;
    let rd = d, rt = mDt;
    while (spDist + rd >= 1000 && rd > 0) {
      const need = 1000 - spDist;
      const pt = rt * (need / rd);
      splits.push({ km: kmIdx++, dist: 1000, pace: spTime + pt });
      rd -= need; rt -= pt; spDist = 0; spTime = 0;
    }
    spDist += rd; spTime += rt;
  }
  if (spDist >= 50 && spTime > 0) {
    splits.push({ km: kmIdx, dist: spDist, pace: spTime / (spDist / 1000) });
  }

  const elapsedS = smoothed.length ? smoothed[smoothed.length - 1].ts - smoothed[0].ts : 0;
  const movingPace = distM > 0 ? movingS / (distM / 1000) : 0;

  document.getElementById("kpiDist").textContent = `${(distM / 1000).toFixed(2)} km`;
  document.getElementById("kpiPace").textContent = fmtPace(movingPace);
  document.getElementById("kpiMoving").textContent = fmtDur(movingS);
  document.getElementById("kpiElapsed").textContent = fmtDur(elapsedS);
  document.getElementById("pipelineStats").textContent =
    `Raw: ${raw.length} pts -> Outliers dropped: ${outliersDropped} -> Stationary flagged: ${stationaryFlagged} -> RDP simplified: ${simplified.length} pts`;
  document.getElementById("polylineBox").textContent = encodePolyline(simplified);

  const splitsEl = document.getElementById("splitsContainer");
  splitsEl.innerHTML = "";
  const maxPace = Math.max(...splits.map((s) => s.pace), 360);
  for (const s of splits) {
    const row = document.createElement("div");
    row.className = "split-row";
    row.innerHTML = `<span>km ${s.km}</span><div class="split-bar-bg"><div class="split-bar-fill" style="width:${Math.min(100, (s.pace / maxPace) * 100)}%"></div></div><span>${fmtPace(s.pace)}</span>`;
    splitsEl.appendChild(row);
  }

  const coachPayload = {
    current_run: {
      distance_km: Number((distM / 1000).toFixed(2)),
      moving_time_s: Math.round(movingS),
      moving_pace_s_per_km: Math.round(movingPace),
      split_paces_s_per_km: splits.map((s) => Math.round(s.pace)),
    },
    history_summary: {
      rolling_7d_distance_km: Number((19.3 + distM / 1000).toFixed(1)),
      days_since_last_hard_effort: 4,
    },
  };
  document.getElementById("coachSummary").textContent =
    `Logged ${(distM / 1000).toFixed(2)} km at ${fmtPace(movingPace)} moving pace.`;
  document.getElementById("coachAdjustments").innerHTML = `
    <li><strong>[mid]</strong> Splits stayed steady; maintain even cadence through kilometer 3.</li>
    <li><strong>[pre]</strong> Weekly load is climbing; keep tomorrow's run strictly easy aerobic.</li>
    <li><strong>[post]</strong> Do 5 minutes of calf/hip-flexor mobility and hydrate.</li>`;
  document.getElementById("coachJson").textContent = JSON.stringify(coachPayload, null, 2);

  drawCanvas();
}

function drawCanvas() {
  const canvas = document.getElementById("routeCanvas");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!currentResult || !currentResult.raw.length) return;

  const all = currentResult.raw;
  const lats = all.map((p) => p.lat), lons = all.map((p) => p.lon);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const pad = 36;
  const w = canvas.width - pad * 2, h = canvas.height - pad * 2;
  const spanLon = Math.max(1e-5, maxLon - minLon);
  const spanLat = Math.max(1e-5, maxLat - minLat);
  const scale = Math.min(w / spanLon, h / spanLat);
  const proj = (p) => [
    pad + (p.lon - minLon) * scale + (w - spanLon * scale) / 2,
    canvas.height - pad - (p.lat - minLat) * scale - (h - spanLat * scale) / 2,
  ];

  const drawPath = (pts, color, width, dash = []) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = proj(p);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  if (document.getElementById("showRaw").checked) {
    drawPath(currentResult.raw, "rgba(248, 81, 73, 0.55)", 1.5, [4, 3]);
  }
  if (document.getElementById("showCleaned").checked) {
    drawPath(currentResult.simplified, "#3fb950", 3.2);
  }

  const [sx, sy] = proj(currentResult.simplified[0]);
  ctx.fillStyle = "#58a6ff";
  ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill();
}

document.getElementById("demoBtn").addEventListener("click", () => {
  currentResult = runPipeline(generateDemoPoints());
  render();
});

document.getElementById("binInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  currentResult = runPipeline(parseTraceBin(buf));
  render();
});

document.getElementById("showRaw").addEventListener("change", drawCanvas);
document.getElementById("showCleaned").addEventListener("change", drawCanvas);

currentResult = runPipeline(generateDemoPoints());
render();
