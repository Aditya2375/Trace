import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface WaitlistSubmission {
  email: string;
  name?: string;
  weeklyRuns: string;
  notes?: string;
}

export interface WaitlistResult {
  status: "created" | "duplicate" | "error";
  message: string;
}

export interface WaitlistCountSnapshot {
  count: number;
  syncedAt: string;
  syncedAtIst: string;
  scheduleSlot: string;
  nextSyncIst: string;
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim();

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseKey) {
    return null;
  }
  if (!client) {
    client = createClient(supabaseUrl, supabaseKey);
  }
  return client;
}

export function isValidEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return (
    trimmed.length >= 5 &&
    trimmed.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
  );
}

function formatIst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Recently synced IST";
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date)} IST`;
}

function getNextIstSlot(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  return hour < 12 ? "12:00 PM IST" : "12:00 AM IST";
}

export async function fetchWaitlistCount(): Promise<number | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_waitlist_count");
  if (error || typeof data !== "number") {
    return null;
  }
  return data;
}

export async function fetchWaitlistCountSnapshot(): Promise<WaitlistCountSnapshot | null> {
  try {
    const res = await fetch("/api/waitlist-count", {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = (await res.json()) as Partial<WaitlistCountSnapshot>;
        if (typeof body.count === "number") {
          return {
            count: body.count,
            syncedAt: body.syncedAt ?? new Date().toISOString(),
            syncedAtIst: body.syncedAtIst ?? formatIst(new Date().toISOString()),
            scheduleSlot: body.scheduleSlot ?? "noon-ist",
            nextSyncIst: body.nextSyncIst ?? getNextIstSlot(),
          };
        }
      }
    }
  } catch {
    // Fall back to direct Supabase snapshot read in local Vite dev.
  }

  const sb = getSupabaseClient();
  if (!sb) return null;

  const { data: snapRow } = await sb
    .from("waitlist_count_snapshot")
    .select("signup_count, synced_at, schedule_slot")
    .eq("id", 1)
    .maybeSingle();

  if (snapRow && typeof snapRow.signup_count === "number") {
    return {
      count: snapRow.signup_count,
      syncedAt: snapRow.synced_at,
      syncedAtIst: formatIst(snapRow.synced_at),
      scheduleSlot: snapRow.schedule_slot ?? "initial",
      nextSyncIst: getNextIstSlot(),
    };
  }

  const liveCount = await fetchWaitlistCount();
  if (liveCount === null) return null;
  const nowIso = new Date().toISOString();
  return {
    count: liveCount,
    syncedAt: nowIso,
    syncedAtIst: formatIst(nowIso),
    scheduleSlot: "manual",
    nextSyncIst: getNextIstSlot(),
  };
}

export async function submitWaitlistSignup(
  input: WaitlistSubmission
): Promise<WaitlistResult> {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return {
      status: "error",
      message: "Enter a valid email address (for example, alex@domain.com).",
    };
  }

  const sb = getSupabaseClient();
  if (!sb) {
    return {
      status: "error",
      message: "Waitlist signup is temporarily unavailable. Please try again shortly.",
    };
  }

  const { error } = await sb.from("waitlist_signups").insert({
    email,
    name: input.name?.trim() || null,
    weekly_runs: input.weeklyRuns || null,
    notes: input.notes?.trim() || null,
    source: "vercel-waitlist",
  });

  if (error) {
    if (error.code === "23505") {
      return {
        status: "duplicate",
        message: "This email is already on the Batch 01 list—we'll write when units ship.",
      };
    }
    return {
      status: "error",
      message: "Could not save your spot right now. Please try again in a moment.",
    };
  }

  return {
    status: "created",
    message: "You're in. Spot reserved for Trace Batch 01.",
  };
}
