import {
  isAuthorizedCronRequest,
  refreshWaitlistSnapshot,
} from "../_lib/waitlistSnapshot";

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const snapshot = await refreshWaitlistSnapshot("midnight-ist");
  if (!snapshot) {
    return Response.json(
      { error: "Failed to sync waitlist count from Supabase" },
      { status: 500 }
    );
  }

  return Response.json({ ok: true, ...snapshot }, { status: 200 });
}
