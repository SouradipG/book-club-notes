import {
  IDEMPOTENCY_KEY_HEADER,
  type NoteListResponse,
  type NoteResponse,
} from "@bcn/shared";
import { Router } from "express";
import { parseInput } from "../../http/validate";
import { parseBookId } from "../books/books.schemas";
import {
  CreateNoteBody,
  parseIdempotencyKey,
  parseNoteId,
  UpdateNoteBody,
} from "./notes.schemas";
import type { NotesService } from "./notes.service";

/**
 * Validation order: book id shape (404), note id shape (400), body (400), then
 * the service checks the book exists (404) and applies the text rules (400).
 */
export function createNotesRouter(service: NotesService): Router {
  const router = Router();

  router.get("/books/:bookId/notes", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const body: NoteListResponse = {
      notes: await service.listNotes(res.locals.readerId, bookId),
    };
    res.json(body);
  });

  router.post("/books/:bookId/notes", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const input = parseInput(CreateNoteBody, req.body);
    const idempotencyKey = parseIdempotencyKey(req.get(IDEMPOTENCY_KEY_HEADER));

    const { note, replayed } = await service.createNote({
      readerId: res.locals.readerId,
      bookId,
      text: input.text,
      pinnedAtSec: input.pinnedAtSec,
      idempotencyKey,
    });
    if (replayed) res.set("Idempotent-Replayed", "true");
    const body: NoteResponse = { note };
    res.status(replayed ? 200 : 201).json(body);
  });

  router.patch("/books/:bookId/notes/:noteId", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const noteId = parseNoteId(req.params.noteId);
    const input = parseInput(UpdateNoteBody, req.body);

    const note = await service.updateNote({
      readerId: res.locals.readerId,
      bookId,
      noteId,
      text: input.text,
      pinnedAtSec: input.pinnedAtSec,
    });
    const body: NoteResponse = { note };
    res.json(body);
  });

  router.delete("/books/:bookId/notes/:noteId", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const noteId = parseNoteId(req.params.noteId);
    await service.deleteNote(res.locals.readerId, bookId, noteId);
    res.status(204).end();
  });

  return router;
}
