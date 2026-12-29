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

export async function fetchWaitlistCount(): Promise<number | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_waitlist_count");
  if (error || typeof data !== "number") {
    return null;
  }
  return data;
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
    preferred_target: "unsure",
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
