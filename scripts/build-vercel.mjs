// Assembles the Vercel deployment using the Build Output API (v3):
// https://vercel.com/docs/build-output-api
//
// Run after the web build (see "build:vercel" in package.json):
//   .vercel/output/
//     static/                  served by Vercel's CDN
//       assets/*               hashed JS/CSS from web/dist
//       theme-init.js          sets a saved light/dark choice before first paint
//       videos/intro.mp4       the intro video (Range requests supported)
//     functions/server.func/   ONE Node function: the Express app
//       index.mjs              server/src/vercel.ts bundled with all dependencies
//       web/index.html         returned by Express for app routes (with CSP headers)
//     config.json              routing: CDN files first, everything else to Express
//
// The server is bundled (rather than deployed as source) because it imports
// the shared package as TypeScript and Vercel doesn't bundle application code.
import { cp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDist = join(root, "web", "dist");
const out = join(root, ".vercel", "output");
const fn = join(out, "functions", "server.func");
const log = (message) => process.stdout.write(`[build-vercel] ${message}\n`);

try {
  await stat(join(webDist, "index.html"));
} catch {
  process.stderr.write(
    "web/dist/index.html not found: run `npm run build -w web` first.\n",
  );
  process.exit(1);
}

await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });

// 1. Static files for the CDN: the built app (minus index.html) and the video.
await cp(webDist, join(out, "static"), {
  recursive: true,
  filter: (src) =>
    !(basename(src) === "index.html" && dirname(src) === webDist),
});
await cp(
  join(root, "server", "assets", "video"),
  join(out, "static", "videos"),
  {
    recursive: true,
  },
);
log("static: web/dist (without index.html) + videos/");

// 2. The Express app as one bundled ES module.
await build({
  entryPoints: [join(root, "server", "src", "vercel.ts")],
  outfile: join(fn, "index.mjs"),
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
  // Optional MongoDB driver add-ons we don't use; the driver loads them lazily
  // inside try/catch, so leaving them out is safe.
  external: [
    "kerberos",
    "@mongodb-js/zstd",
    "@aws-sdk/credential-providers",
    // Not gcp-metadata: MongoDB loads it only optionally, but the Gemini SDK's
    // auth library requires it at load time, so it must be bundled.
    "snappy",
    "socks",
    "aws4",
    "mongodb-client-encryption",
  ],
  // Bundled CommonJS dependencies (Express etc.) expect require/__dirname,
  // which ES modules don't have; recreate them.
  banner: {
    js: [
      'import { createRequire as __createRequire } from "node:module";',
      'import { fileURLToPath as __fileURLToPath } from "node:url";',
      'import { dirname as __pathDirname } from "node:path";',
      "const require = __createRequire(import.meta.url);",
      "const __filename = __fileURLToPath(import.meta.url);",
      "const __dirname = __pathDirname(__filename);",
    ].join("\n"),
  },
});
await mkdir(join(fn, "web"), { recursive: true });
await cp(join(webDist, "index.html"), join(fn, "web", "index.html"));
await writeFile(
  join(fn, ".vc-config.json"),
  JSON.stringify(
    {
      runtime: "nodejs24.x",
      handler: "index.mjs",
      launcherType: "Nodejs",
      // Long enough for a streamed AI summary (its own timeouts are 15 s to
      // the first bullet and 45 s in total). Hobby allows up to 300 s.
      maxDuration: 60,
      // Send each written chunk to the browser as it's produced, instead of
      // buffering the whole response (the summary streams NDJSON lines).
      supportsResponseStreaming: true,
    },
    null,
    2,
  ),
);
log("function: server.func (Express, bundled)");

// 3. Routing.
const config = {
  version: 3,
  routes: [
    {
      src: "^/assets/(.*)$",
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
      continue: true,
    },
    {
      src: "^/videos/(.*)$",
      headers: {
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
      continue: true,
    },
    {
      // Not content-hashed (it must keep its name for index.html), so it is
      // always revalidated: a new deploy's version is picked up at once.
      src: "^/theme-init\\.js$",
      headers: {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
      continue: true,
    },
    // Files that exist in static/ are served by the CDN...
    { handle: "filesystem" },
    // ...and everything else goes to Express, which sees the original URL:
    // /api/* is the API, app routes get index.html, anything else a JSON 404.
    { src: "^/(.*)$", dest: "/server" },
  ],
};
await writeFile(join(out, "config.json"), JSON.stringify(config, null, 2));
log("config.json written");
