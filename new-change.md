# New changes

This release has four changes. The first three ship in both the web app (`book-app`) and the mobile app (`book-mobile-app`); the fourth is mobile only.

1. Book category
2. Ebook source (Kindle is no longer a format)
3. Afterword, plus a new bottom navigation
4. Library filters: dropdowns instead of 12 pill buttons (mobile)

> **Before you deploy:** apply the new migration [`book-app/supabase/migrations/20261209000001_afterword.sql`](book-app/supabase/migrations/20261209000001_afterword.sql) (file 19; see [`book-app/supabase/README.md`](book-app/supabase/README.md)), with `supabase db push` or the SQL editor. It is re-runnable. Afterword fails to load until the tables exist. Categories and ebook sources don't need any database change, because books are stored as JSON.

---

## 1. Book category

- Add Book and Edit Book have a new optional **Category** field, directly below Author.
- The list has 24 predefined categories in a fixed order: Fiction, Romance, Fantasy, Science Fiction, Mystery & Thriller, Horror, Historical Fiction, Young Adult, Children's Books, Biography & Memoir, Self-Help, Business & Economics, Psychology, Philosophy, History, Science & Technology, Religion & Spirituality, Education & Reference, Poetry, Comics & Graphic Novels, Travel, Cooking & Food, Art & Photography, Health & Fitness.
- A book has at most one category.
  - **Web:** the category is picked from a dropdown and can be removed with **Clear**.
  - **Mobile:** tapping the field opens a bottom sheet. The current choice is highlighted and checked, and **Clear** removes it.
- The category is saved on the book, shown in Book Details, and already selected when the book is edited.
- The API accepts only one of the 24 values, or `""` to clear it.

**Data:** a new optional field `category` on the book record.

## 2. Ebook source

- **Kindle is no longer a format.** The Physical and E-book format options and the library's format filter drop Kindle.
- **Ebook Source** is a required dropdown. It appears only when the format is E-book, just before Notes. Its options are Kindle, Apple Books, Google Play Books, Website URL and App, with the placeholder "Select ebook source".
  - Choosing **App** shows an optional **App Name** field.
  - Choosing **Website URL** shows an optional **Reference Link** field. The link is never checked or fetched.
- Saving an E-book without a source shows an inline error. The API also rejects it, but only for single-book saves: a whole-library save still accepts older E-books that have no source.
- **Editing behaviour:**
  - While the form is open, App Name and Reference Link each keep what was typed, so switching between App and Website URL loses nothing. Only the value for the selected source is saved.
  - Changing the format away from E-book hides these fields but keeps their saved values.
- Book Details shows the source, plus the app name or link. The link is clickable only when it starts with `http://` or `https://`.
- **Existing books:** nothing is migrated. Books stored with format `"Kindle"` keep that value, and the API still accepts it. The apps show and filter those books as an E-book with source Kindle.

**Data:**
- `ebookSourceType` takes one of `kindle`, `apple_books`, `google_play_books`, `website` or `app`.
- `ebookSourceReference` holds the app name or URL.
- Both are optional, camelCase like the other book fields, and the API never clears them.

## 3. Afterword and new navigation

### Navigation

- **Bottom bar:** Library, Afterword, a central **+** button, Digest, Profile. Library is still the landing screen.
- **Notifications** leaves the bottom bar and becomes a bell in the top-right of the header, with the Booklod logo still on the left. An orange dot shows when there's an announcement. Tapping the bell opens the existing Notifications screen, which now has a back button.
- **The + button:** on the Afterword tab it opens Create Post. On every other tab it opens Add Book.

### Afterword

Afterword is a community feed where readers share thoughts about books. Every post must be about a book.

- **Feed:** newest first, 20 posts per page. Each post shows the author's photo and name, how long ago it was posted (marked if edited), the book's cover, title and author, the text, and the comment count. A "Share your thoughts about a book…" prompt sits at the top.
- **Create Post** has a "Your thoughts?" field (multiline, up to 4,000 characters) and a required **Select a book** search.
  - The search matches title or author through Open Library, waits 400 ms after typing, and starts at 2 characters.
  - Results show only title and author, and one book can be selected.
  - The selected book (with its cover) is shown before posting.
  - The search shows loading, no-result and error states.
  - **Post** stays disabled until both fields are filled.
- **Comments and replies** stop at exactly two levels:
  - A comment responds to the post. A reply responds to a comment and appears directly under it.
  - Replies have no Reply button.
  - The API and a database trigger both reject a reply to a reply, or a reply to a comment on a different post.
- **Edit and delete:** people can edit or delete only their own posts, comments and replies, from a "⋯" menu.
  - Editing a post changes the text only; the book stays.
  - Deleting a post removes its comments. Deleting a comment removes its replies.
- The comment count includes replies.

### Backend

| | |
|---|---|
| Tables | `afterword_posts`, `afterword_comments` (`parent_id` set = reply) |
| Rules in the database | length checks, Open Library work-key format, a trigger that enforces two levels and stops comments moving between posts or parents, cascade deletes (including on account deletion) |
| Access | RLS on, with no grants to `anon` or `authenticated`. Only the API, using the service role, reads and writes these tables, and every write is checked against the signed-in user's id. |
| Book reference stored | Open Library work key, title, author, and cover **id** (not a URL; the apps build the `covers.openlibrary.org` URL) |

**API (`/api/v1`):**

| Method | Path | Notes |
|---|---|---|
| GET | `/afterword/posts?cursor=` | Feed, 20 per page |
| POST | `/afterword/posts` | `{ body, book: { key, title, author, coverId } }` |
| GET | `/afterword/posts/:id` | Post plus comment threads |
| PATCH / DELETE | `/afterword/posts/:id` | Owner only |
| POST | `/afterword/posts/:id/comments` | `{ body, parentId? }`; `parentId` makes it a reply |
| PATCH / DELETE | `/afterword/comments/:id` | Owner only |
| GET | `/afterword/avatars/:userId?v=` | Profile photos of people who have posted or commented, served as cacheable images instead of embedding base64 photos in every response |
| GET | `/books/works?q=` | Title-or-author Open Library search (rate-limited) |

Requests to Open Library now send a `User-Agent` header, as Open Library asks API clients to.

### Where the code is

- **Web:** `book-app/features/afterword/`, `book-app/app/app/afterword/`, `book-app/features/app/AppShell.tsx`
- **Mobile:** `book-mobile-app/src/features/afterword/`, `book-mobile-app/src/app/afterword/`, `book-mobile-app/src/app/(tabs)/_layout.tsx`, `book-mobile-app/src/components/layout/Screen.tsx`
- **API:** `book-app/lib/api/services/afterword.ts`, `book-app/app/api/v1/afterword/`

## 4. Library filters (mobile)

The filter panel in the mobile Library used to show 12 pill buttons in three rows:

- Format: All, Physical, E-book, and Kindle (before Kindle was removed)
- Reading status: All, To Read, Reading, Done Reading
- Ownership: All, Have It, Lent Out, Given Away, No Longer Have It

These are now **three dropdowns** in a "Filter by" panel: **Format** (All formats), **Status** (Any status) and **Ownership** (Any). Each one opens the same bottom-sheet picker as Category.

- **Fewer controls:** three dropdowns take less space than 12 buttons and stay readable on small screens. The rows no longer scroll sideways.
- **Active filter count:** the filter button shows how many filters are active (for example "2"), instead of a plain dot.
- **Clear all:** one tap resets every filter. A **Clear filters** button also appears when no books match.
- **Ownership is locked for E-books:** choosing E-book resets Ownership and disables it, with the note "Ownership applies to physical books only", because only physical books have ownership.
- **Simpler animation:** the chip "pop-in" animation is replaced by one short open/close transition, which is instant when the OS "reduce motion" setting is on.

Code: `book-mobile-app/src/features/library/screens/LibraryScreen.tsx`, using `SelectField.tsx`, which gained a `disabled` option.

## Notes

- Afterword uses the app's existing colour tokens. These differ slightly from the hex values in the Afterword brief, and keeping them avoids changing other screens.
- Afterword has not yet been tested end to end against a real database with signed-in users. Typecheck, lint and unit tests pass in both apps: the unit tests cover validation, the feed cursor and the two-level comment rule.
