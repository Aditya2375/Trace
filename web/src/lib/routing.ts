export const ROUTE_WAITLIST = "/waitlist";
export const ROUTE_LIVE_DEMO = "/live-demo";

export type AppRoute = "redirect-waitlist" | "waitlist" | "live-demo" | "not-found";

/** Strip query/hash and trailing slashes (preserving root "/") for route matching. */
export function normalizePath(rawPath: string): string {
  const pathOnly = rawPath.split(/[?#]/)[0] || "/";
  if (pathOnly.length > 1 && pathOnly.endsWith("/")) {
    return pathOnly.replace(/\/+$/, "") || "/";
  }
  return pathOnly || "/";
}

/** Resolve a URL path to one of the active Trace SPA routes. */
export function resolveRoute(rawPath: string): AppRoute {
  const path = normalizePath(rawPath);
  if (path === "/" || path === "/home" || path === "/index.html") {
    return "redirect-waitlist";
  }
  if (path === ROUTE_WAITLIST) {
    return "waitlist";
  }
  if (path === ROUTE_LIVE_DEMO) {
    return "live-demo";
  }
  return "not-found";
}
