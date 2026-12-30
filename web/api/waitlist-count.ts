import { readWaitlistSnapshot } from "./_lib/waitlistSnapshot";

export async function GET(): Promise<Response> {
  const snapshot = await readWaitlistSnapshot();
  if (!snapshot) {
    return Response.json(
      { error: "Waitlist count unavailable" },
      { status: 503 }
    );
  }

  return Response.json(snapshot, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
