/**
 * Resolve a `public/` asset against the deployment base so the same bundle works
 * from `tauri://localhost`, from the dev server at `/`, and from a web host that
 * serves the app under a sub-path (e.g. GitHub Pages `/narutoTCG/`).
 *
 * Idempotent: passing an already-resolved URL returns it unchanged, so it is safe to
 * wrap values that may have been resolved by a module constant.
 */
export function assetUrl(path: string): string {
  if (!path) return path;
  // Absolute URLs and data URIs (custom playmats / card backs) pass straight through.
  if (/^(?:[a-z]+:)?\/\//i.test(path) || path.startsWith("data:")) return path;

  const base = import.meta.env.BASE_URL || "/";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  const clean = path.replace(/^\/+/, "");

  // Already carries the base prefix: leave it alone instead of doubling it.
  if (prefix !== "/" && `/${clean}`.startsWith(prefix)) return `/${clean}`;

  return `${prefix}${clean}`;
}
