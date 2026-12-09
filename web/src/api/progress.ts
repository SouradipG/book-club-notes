import type {
  Progress,
  ProgressResponse,
  SaveProgressRequest,
  SaveProgressResponse,
} from "@bcn/shared";
import { apiFetch } from "./client";

export const progressKeys = {
  detail: (bookId: string) => ["progress", bookId] as const,
};

const progressPath = (bookId: string) =>
  `/api/books/${encodeURIComponent(bookId)}/progress`;

export async function fetchProgress(
  bookId: string,
  signal?: AbortSignal,
): Promise<Progress> {
  const body = await apiFetch<ProgressResponse>(progressPath(bookId), {
    ...(signal ? { signal } : {}),
  });
  return body.progress;
}

export function saveProgress(
  bookId: string,
  save: SaveProgressRequest,
  options: { keepalive?: boolean } = {},
): Promise<SaveProgressResponse> {
  return apiFetch<SaveProgressResponse>(progressPath(bookId), {
    method: "PUT",
    json: save,
    ...(options.keepalive ? { keepalive: true } : {}),
  });
}
