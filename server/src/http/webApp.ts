import { extname, sep } from "node:path";
import express, { type RequestHandler, Router } from "express";

/**
 * Serves the built React app from the same origin as the API:
 *  - files from the build (hashed /assets/* are cached for a year), and
 *  - index.html for app routes such as /books/walden, so a refresh or a
 *    shared link loads the app, which then shows the right page.
 * API paths and file-like paths (with an extension) are never answered with
 * index.html: they fall through to the JSON 404.
 */
export function webApp(webDir: string): Router {
  const router = Router();

  router.use(
    express.static(webDir, {
      index: false, // "/" goes through the fallback below, with no-cache
      setHeaders: (res, filePath) => {
        // Vite puts only content-hashed files in assets/, so they never change.
        if (filePath.includes(`${sep}assets${sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );

  const indexFallback: RequestHandler = (req, res, next) => {
    const isPageRoute =
      (req.method === "GET" || req.method === "HEAD") &&
      !req.path.startsWith("/api/") &&
      req.path !== "/api" &&
      extname(req.path) === "";
    if (!isPageRoute) {
      next();
      return;
    }
    // Always revalidate the page itself, so a new deploy is picked up at once.
    res.setHeader("Cache-Control", "no-cache");
    // `root` matters: given a full path instead, send refuses any path with a
    // dot-folder in it (e.g. a project under .vercel/ or ~/.local/).
    res.sendFile("index.html", { root: webDir }, (err) => {
      if (err) next(err);
    });
  };
  router.use(indexFallback);

  return router;
}
