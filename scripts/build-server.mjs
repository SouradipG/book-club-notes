// Bundles the standalone server (server/src/server.ts) into
// server/dist/server.mjs for the Docker image: `node server/dist/server.mjs`
// runs the API and serves the built web app (web/dist) and the intro video
// (server/assets/video), found relative to the bundle exactly as from source.
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { bundleServer } from "./bundle-server.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
await bundleServer({
  entry: join(root, "server", "src", "server.ts"),
  outfile: join(root, "server", "dist", "server.mjs"),
});
process.stdout.write("[build-server] server/dist/server.mjs\n");
