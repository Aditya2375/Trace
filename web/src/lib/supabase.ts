import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type PreferredTarget = "nrf52840" | "esp32c3" | "unsure";

export interface WaitlistSubmission {
  email: string;
  name?: string;
  preferredTarget: PreferredTarget;
  weeklyRuns: string;
  notes?: string;
}

export interface WaitlistResult {
  status: "created" | "duplicate" | "error";
  message: string;
}

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseKey = (
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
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
  return trimmed.length >= 5 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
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

export async function submitWaitlistSignup(input: WaitlistSubmission): Promise<WaitlistResult> {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { status: "error", message: "Please enter a valid email address." };
  }

  const sb = getSupabaseClient();
  if (!sb) {
    return {
      status: "error",
      message: "Supabase environment variables are not configured on this deployment.",
    };
  }

  const { error } = await sb.from("waitlist_signups").insert({
    email,
    name: input.name?.trim() || null,
    preferred_target: input.preferredTarget,
    weekly_runs: input.weeklyRuns || null,
    notes: input.notes?.trim() || null,
    source: "vercel-waitlist",
  });

  if (error) {
    if (error.code === "23505") {
      return {
        status: "duplicate",
        message: "You're already on the Trace Batch 01 waitlist—we'll email you when units open.",
      };
    }
    return {
      status: "error",
      message: error.message || "Could not save your spot right now. Please try again.",
    };
  }

  return {
    status: "created",
    message: "You're in. We saved your spot for Trace Batch 01.",
  };
}
