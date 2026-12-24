# Documents and files of the assistant

Status (issue [#203](https://github.com/mirshahreza/AppEndO-Platform/issues/203), part one, step 8): **built**.

The assistant searches and reads documents people keep in the app, and makes Word, Excel and PDF files. Contract: `src/shared/api/contracts/documents/types.ts`. Service: `src/server/services/documents/`. Table: `base_documents` (`changes/0035`); the bytes are in the File Store (`base_files`).

## Who may read what

| Scope | Read | Add and delete |
|---|---|---|
| `personal` | Its owner only, not an admin | Its owner |
| `organization` | Everyone signed in, or the roles chosen when it was added; an admin always | An admin |

"My" level `owned` ([my-ownership.md](../standards/my-ownership.md), assumed). One function, `mayRead`, decides for the list, the search, the text and the download. The search picks the documents the user may read **before** it looks at any text, so an excerpt never comes from another one. What a user may not read is 404. The assistant has no way around this: it calls the same routes as the user, also in the background under a grant.

Deleting a document deletes its file. Deleting a user (`deleteUserData.service.ts`) deletes their own documents, files, chats and assistant runs in one transaction. Documents of the organization they added stay, in the name of the built-in administrator.

## Finding and reading

`core.documents.search` finds at most 8 parts (2 per document) by their words, not by meaning: Persian and Arabic letters are folded and word endings are tolerated. SQL picks at most 40 documents with most of the words, then the parts are ranked (BM25). `core.documents.get` reads one document in parts of 12,000 characters.

The text of a document is untrusted, like every operation result: after reading it, a run cannot send anything out, and its unasked writes ask.

| File | Read as |
|---|---|
| Word (`docx`) | Text, headings and tables. Not: headers, footers, comments, deleted text, pictures |
| Excel (`xlsx`) | Every visible sheet as a table, with the last computed values |
| PDF | The text of its pages, line by line. Not: scanned pages, pictures, and files whose fonts do not name their letters |
| `txt`, `md`, `csv` | As it is |

Limits: 10 MB a file, 30 MB unpacked, 300,000 characters of text (the document then says its end is missing), 200 documents a user, 500 for the organization. A PDF without any text (scanned) is refused with a message ([#303](https://github.com/mirshahreza/AppEndO-Platform/issues/303)); one with some scanned pages is kept without them. A PDF attached to a chat message still goes to a model that can see. Word and Excel files attached to a chat message are read as text by the same reader, up to 60,000 characters.

**How a PDF is read** ([#303](https://github.com/mirshahreza/AppEndO-Platform/issues/303)): a PDF holds drawn glyphs, not sentences. `pdfText.ts` opens it with `unpdf` (PDF.js) in a thread of its own, one file at a time, with 30 seconds and 512 MB, and notes where every glyph lands; pictures are not unpacked. `pdfLayout.ts` makes lines from them: right-to-left order, joined shapes back to letters, ZWNJ, brackets, numbers and dates. The text PDF.js gives by itself is not used: it swaps the letters of "لا" in files made by Word and loses every ZWNJ. Known limits: a wide gap becomes ` | `, but narrow table columns are only apart by a space, and "شماره‌ی" may lose its ZWNJ (the search does not mind).

## Making a file

`core.documents.create` takes a title and simple Markdown and saves the file as the user's own document, so it can be found, read and downloaded later. It is a write: the user is asked, or allowed it ahead of time in a grant.

- **Word** and **PDF**: headings, paragraphs, lists, tables, bold. Persian and Arabic run from right to left.
- **Excel**: each table is a sheet. Plain numbers become numbers; codes with a leading zero stay text. No formulas: a value that starts with `=` stays text.
- **PDF** is printed by Edge or Chrome on the server, because the PDF library cannot join Persian letters. Edge is part of Windows; on another server install one, or name it in `APPENDO_PDF_BROWSER`, with a font that has Persian letters. As root, Chrome runs without its sandbox, or it would not start. The public Docker image has no browser. Without it the operation says so and offers Word. The page holds only escaped text and may load nothing.

## Where users see it

**Documents** in the chat header: the user's own, and the organization's. A dialog and not a page, so it is there in every portal.
