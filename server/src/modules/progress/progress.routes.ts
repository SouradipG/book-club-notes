import type { ProgressResponse, SaveProgressResponse } from "@bcn/shared";
import { Router } from "express";
import { parseInput } from "../../http/validate";
import { parseBookId } from "../books/books.schemas";
import { SaveProgressBody } from "./progress.schemas";
import type { ProgressService } from "./progress.service";

export function createProgressRouter(service: ProgressService): Router {
  const router = Router();

  router.get("/books/:bookId/progress", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const body: ProgressResponse = {
      progress: await service.getProgress(res.locals.readerId, bookId),
    };
    res.json(body);
  });

  router.put("/books/:bookId/progress", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const { positionSec, clientTs } = parseInput(SaveProgressBody, req.body);
    const body: SaveProgressResponse = await service.saveProgress(
      res.locals.readerId,
      bookId,
      positionSec,
      clientTs,
    );
    res.json(body);
  });

  return router;
}
