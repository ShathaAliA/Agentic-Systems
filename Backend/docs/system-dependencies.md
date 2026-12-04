# System dependencies

- Python 3.13 (the tested Core/runtime target).
- PostgreSQL 17+ with pgvector for the full tenant document schema.
- Install requirements-test.txt for verification; it includes requirements.txt.
- Arabic scanned PDF/image support requires Tesseract and the ara language pack.
  OCR availability is required for that acceptance path, not an optional success
  with empty extracted text. OCR quality has not been certified by the sync fixes.
- Digital Arabic PDFs are read from their text layer, with right-to-left lines joined
  in reading order and Arabic presentation forms mapped back to ordinary letters.
  When that text layer looks unreliable (a lam-alef read backwards such as «األقل»,
  letters stored in display order, or glyphs mapped to unrelated characters), the
  page is read with OCR at 300 dpi instead. Each extracted page records its
  `extraction_method`: `text`, `ocr` (scanned), `text+ocr` (text plus images) or
  `ocr_fallback`. The reviewer's correction step before publishing stays in place.
  OCR completeness depends on the Tesseract build and Arabic model: the project image
  reads the sample PDFs D1-v1 and D6 completely, while Ubuntu 24.04's packages (used
  by the CI host) drop their footer line and misread a word. Use the image's
  Tesseract for real documents.

pgvector is an untrusted extension. A separate DBA/bootstrap identity must install
it in each NEW tenant database before owner-scoped migrations; never grant the API
or regular provisioning worker superuser access. The full-schema synthetic worker
CI test demonstrates this split. Do not apply it to HR/Finance or activate Legal.

The legacy Backend/scripts PoC setup/E2E/generator were removed. The approved PoC
branch is deferred; no PoC commands are part of this synchronization check.

```powershell
tesseract --version
tesseract --list-langs
```

For paid questions, configure reviewed OpenAI model prices and bounded usage as
specified in sync-blocker-verification.md. Missing configuration fails closed.
