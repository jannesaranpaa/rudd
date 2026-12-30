/**
 * # App paths for the static host
 *
 * The web app is a single page app served from an Object Storage bucket
 * behind Edge Services. Neither can rewrite `/me` to `/index.html`. The
 * bucket's error document does serve the app for any missing path, but with
 * status 404, which link previews, search engines and monitoring read as
 * "missing".
 *
 * So every page of the app also gets its own copy of `index.html`, stored
 * under the page's path (`me`, `diary`…) as an extensionless `text/html`
 * object. Then `/me` is a real file and answers 200, while a truly
 * unknown path still answers 404 (and the app shows its not-found page).
 * The release workflow uploads the copies (`.github/workflows/release.yml`).
 *
 * The paths come from TanStack Router's generated route tree, so they can't
 * drift from the app. A route with a `$param` can't be pre-created this
 * way, so it fails the build until there's a decision on how to serve it
 * (docs/architecture.md §9).
 *
 * `node scripts/app-paths.ts` prints the paths, one per line, without the
 * leading slash. Runs directly with Node 24 (type stripping).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The quoted paths in the route tree's `fullPaths: '/' | '/me' | …` type. */
const FULL_PATHS = /fullPaths:((?:\s*\|?\s*'[^']*')+)/;

/**
 * The app's page paths from `routeTree.gen.ts`, without the root (the
 * bucket's index document serves it) and without leading or trailing
 * slashes.
 *
 * @throws if the route tree can't be read, or a route has a `$param`.
 */
export function appPaths(routeTree: string): string[] {
  const union = FULL_PATHS.exec(routeTree)?.[1];
  if (union === undefined) {
    throw new Error("routeTree.gen.ts has no `fullPaths` type. Did the router's output change?");
  }
  const paths = [...union.matchAll(/'([^']*)'/g)].map((match) => match[1] ?? "");

  const dynamic = paths.filter((path) => path.includes("$"));
  if (dynamic.length > 0) {
    throw new Error(
      `Routes with parameters can't be served from the bucket with status 200: ${dynamic.join(", ")}. ` +
        "Use a search parameter instead, or change how the app is hosted (docs/architecture.md §9).",
    );
  }

  return [...new Set(paths.map((path) => path.replace(/^\/+|\/+$/g, "")))]
    .filter((path) => path !== "")
    .sort();
}

/** CLI: prints the app's paths, one per line. */
function main(): void {
  const source = readFileSync(new URL("../src/routeTree.gen.ts", import.meta.url), "utf8");
  for (const path of appPaths(source)) console.log(path);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
