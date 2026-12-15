import { createServiceClient, requireUserForWrite } from "../../../../../lib/api/auth";
import { handler, json, options, readJson } from "../../../../../lib/api/http";
import { addBookOp, findBook, mutateLibrary } from "../../../../../lib/api/services/library";
import { generateBookId, parseBook, requireEbookSource } from "../../../../../lib/api/validation";

export const OPTIONS = options;
// Saves can upload cover images to Storage (up to 20 per request).
export const maxDuration = 60;

/** POST /api/v1/library/books — add a book. Body: { book: {...} }. A data-URL cover comes back as its Storage URL. */
export const POST = handler(async (request: Request) => {
  const { user } = await requireUserForWrite(request);
  const body = (await readJson(request)) as { book?: unknown } | null;
  const book = requireEbookSource(parseBook(body?.book, generateBookId()));
  const { books, revision } = await mutateLibrary(createServiceClient(), user.id, addBookOp(book), [book]);
  return json({ book: findBook(books, book.id), revision }, 201);
});
