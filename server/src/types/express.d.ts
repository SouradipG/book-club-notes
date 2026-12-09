// Typed per-request values set by our middleware (see http/readerContext.ts).
export {};

declare global {
  namespace Express {
    interface Locals {
      /** The reader this request acts for. Set by readerContext on every request. */
      readerId: string;
    }
  }
}
