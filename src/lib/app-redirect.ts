import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APP_BASE_PATH, appPath } from "./app-path";

/**
 * URL passed to `redirect()` from a Server Action.
 *
 * Next.js 16 copies that string into a no-JS form's HTTP 303 Location and does
 * not add basePath there, so the 303 target must already include it. A
 * JavaScript action (the request carries `next-action`) puts the same string
 * in `x-action-redirect`, and the client `assignLocation` always runs
 * `addBasePath`. Prefixing that argument stacks `/letterbee/letterbee`.
 * Vinext adds basePath on both paths and skips a target that already has it,
 * so an unprefixed fetch target and a prefixed 303 target each stay one prefix.
 */
function serverActionRedirectPath(path: string, fetchAction: boolean): string {
  const prefixed = appPath(path);
  if (!fetchAction) return prefixed;
  return stripAppBasePath(prefixed);
}

function stripAppBasePath(path: string): string {
  const base = APP_BASE_PATH;
  if (!base) return path;
  const splitAt = indexOfSuffix(path);
  const pathname = splitAt === -1 ? path : path.slice(0, splitAt);
  const suffix = splitAt === -1 ? "" : path.slice(splitAt);
  if (pathname === base) return `/${suffix}`;
  if (pathname.startsWith(`${base}/`)) return `${pathname.slice(base.length)}${suffix}`;
  return path;
}

function indexOfSuffix(path: string): number {
  const query = path.indexOf("?");
  const hash = path.indexOf("#");
  if (query === -1) return hash;
  if (hash === -1) return query;
  return Math.min(query, hash);
}

export async function appRedirect(path: string): Promise<never> {
  const headerList = await headers();
  const fetchAction = headerList.get("next-action") !== null;
  return redirect(serverActionRedirectPath(path, fetchAction));
}
