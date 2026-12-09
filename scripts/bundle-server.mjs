// Bundles a server entry point into ONE ES module with all its dependencies,
// so it runs with plain `node` and no node_modules. Used by the Vercel build
// (server/src/vercel.ts) and the Docker image (server/src/server.ts).
import { build } from "esbuild";

/** @param {{ entry: string; outfile: string }} options */
export function bundleServer({ entry, outfile }) {
  return build({
    entryPoints: [entry],
    outfile,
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
}
