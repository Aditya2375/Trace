declare const process: {
  env: Record<string, string | undefined>;
};

export type SyncSlot = "midnight-ist" | "noon-ist" | "initial" | "manual";

export interface WaitlistSnapshotPayload {
  count: number;
  syncedAt: string;
  syncedAtIst: string;
  scheduleSlot: SyncSlot;
  nextSyncIst: string;
}

interface SupabaseEnv {
  url: string;
  key: string;
}

function getSupabaseEnv(): SupabaseEnv | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!url || !key) {
    return null;
  }
  return { url, key };
}

export function formatIstTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "12:00 PM IST";
  }
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return `${formatted} IST`;
}

export function getNextSyncIstLabel(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  return hour < 12 ? "12:00 PM IST" : "12:00 AM IST";
}

function buildHeaders(key: string): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

export async function refreshWaitlistSnapshot(
  slot: Exclude<SyncSlot, "initial">
): Promise<WaitlistSnapshotPayload | null> {
  const env = getSupabaseEnv();
  if (!env) return null;

  const res = await fetch(`${env.url}/rest/v1/rpc/refresh_waitlist_count_snapshot`, {
    method: "POST",
    headers: buildHeaders(env.key),
    body: JSON.stringify({ slot_name: slot }),
  });

  if (!res.ok) {
    return null;
  }

  const rows = (await res.json()) as Array<{
    signup_count: number;
    synced_at: string;
    schedule_slot: SyncSlot;
  }>;
  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row || typeof row.signup_count !== "number") {
    return null;
  }

  return {
    count: row.signup_count,
    syncedAt: row.synced_at,
    syncedAtIst: formatIstTimestamp(row.synced_at),
    scheduleSlot: row.schedule_slot ?? slot,
    nextSyncIst: getNextSyncIstLabel(),
  };
}

export async function readWaitlistSnapshot(): Promise<WaitlistSnapshotPayload | null> {
  const env = getSupabaseEnv();
  if (!env) return null;

  const snapshotRes = await fetch(
    `${env.url}/rest/v1/waitlist_count_snapshot?id=eq.1&select=signup_count,synced_at,schedule_slot`,
    {
      headers: buildHeaders(env.key),
    }
  );

  if (snapshotRes.ok) {
    const rows = (await snapshotRes.json()) as Array<{
      signup_count: number;
      synced_at: string;
      schedule_slot: SyncSlot;
    }>;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (row && typeof row.signup_count === "number") {
      return {
        count: row.signup_count,
        syncedAt: row.synced_at,
        syncedAtIst: formatIstTimestamp(row.synced_at),
        scheduleSlot: row.schedule_slot ?? "initial",
        nextSyncIst: getNextSyncIstLabel(),
      };
    }
  }

  const rpcRes = await fetch(`${env.url}/rest/v1/rpc/get_waitlist_count`, {
    method: "POST",
    headers: buildHeaders(env.key),
    body: "{}",
  });

  if (!rpcRes.ok) return null;
  const count = (await rpcRes.json()) as unknown;
  if (typeof count !== "number") return null;

  const nowIso = new Date().toISOString();
  return {
    count,
    syncedAt: nowIso,
    syncedAtIst: formatIstTimestamp(nowIso),
    scheduleSlot: "manual",
    nextSyncIst: getNextSyncIstLabel(),
  };
}

export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return true;
  }
  return request.headers.get("authorization") === `Bearer ${secret}`;
}
