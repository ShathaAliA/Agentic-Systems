"""File detection, validation, extraction, and normalization.

Supports: PDF (digital + scanned via OCR), DOCX, PPTX, MD, CSV, XLSX, PNG, JPEG.
Returns extraction with real locations (page/slide/sheet).
"""
from pathlib import Path
import csv
import json
import logging
import os
import re
import unicodedata
import uuid
from typing import Any

from openpyxl import load_workbook
from magika import Magika
import pymupdf
from PIL import Image
from docx import Document
from pptx import Presentation
import pytesseract

# ✅ Windows: explicit path (bypass PATH issues)
if os.name == "nt":
    _tess_path = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    if os.path.exists(_tess_path):
        pytesseract.pytesseract.tesseract_cmd = _tess_path

logger = logging.getLogger(__name__)

# Lazy Magika detector (avoid loading at import time)
_detector = None


def get_detector():
    global _detector
    if _detector is None:
        _detector = Magika()
    return _detector


SUPPORTED_TYPES = {
    ".pdf": "pdf",
    ".docx": "docx",
    # .doc (legacy) intentionally excluded (requires tika; not in MVP)
    ".md": "markdown",
    ".csv": "csv",
    ".png": "png",
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".xlsx": "xlsx",
    ".pptx": "pptx",
}

MAX_FILE_SIZE = 20 * 1024 * 1024  # 20 MB
MAX_PDF_PAGES = 100


def detect_file(file_path):
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError("File not found")
    if path.stat().st_size == 0:
        raise ValueError("File is empty")
    if path.stat().st_size > MAX_FILE_SIZE:
        raise ValueError("File exceeds 20 MB limit")

    result = get_detector().identify_path(path)
    return {
        "file_name": path.name,
        "extension": path.suffix.lower(),
        "file_type": str(result.output.label),
        "mime_type": result.output.mime_type,
        "confidence": float(result.score),
    }


def validate_file(extension, detected_type):
    expected_type = SUPPORTED_TYPES.get(extension.lower())
    if expected_type is None:
        return {"is_supported": False, "status": "unsupported_file_type"}

    if extension.lower() == ".pptx" and detected_type in (
        "pptx", "presentation", "powerpoint", "zip"
    ):
        return {"is_supported": True, "status": "accepted_for_format_validation"}

    if expected_type != detected_type:
        return {
            "is_supported": False,
            "status": "extension_mismatch",
            "expected": expected_type,
            "detected": detected_type,
        }
    return {"is_supported": True, "status": "accepted_for_format_validation"}


def validate_format(file_path, file_type):
    path = Path(file_path)
    try:
        if file_type == "pdf":
            with pymupdf.open(str(path)) as doc:
                if not doc.is_pdf:
                    raise ValueError("Not a PDF")
                if doc.needs_pass:
                    return {"is_valid": False, "status": "password_required"}
                if doc.page_count > MAX_PDF_PAGES:
                    return {"is_valid": False, "status": "too_many_pages"}
                for page_number in range(doc.page_count):
                    page = doc.load_page(page_number)
                    _ = page.rect

        elif file_type == "docx":
            document = Document(str(path))
            for paragraph in document.paragraphs:
                _ = paragraph.text
            for table in document.tables:
                for row in table.rows:
                    for cell in row.cells:
                        _ = cell.text

        elif file_type == "pptx":
            prs = Presentation(str(path))
            for slide in prs.slides:
                for shape in slide.shapes:
                    if hasattr(shape, "text"):
                        _ = shape.text

        elif file_type == "markdown":
            with path.open("r", encoding="utf-8-sig", errors="strict") as file:
                for line in file:
                    pass

        elif file_type == "csv":
            with path.open("r", encoding="utf-8-sig", errors="strict", newline="") as file:
                reader = csv.reader(file, strict=True)
                expected_columns = None
                for row in reader:
                    if expected_columns is None:
                        expected_columns = len(row)
                    elif len(row) != expected_columns:
                        raise ValueError("Inconsistent columns")

        elif file_type in ("png", "jpeg"):
            expected_format = {"png": "PNG", "jpeg": "JPEG"}[file_type]
            with Image.open(str(path)) as image:
                if image.format != expected_format:
                    raise ValueError("Image format mismatch")
                image.verify()
            with Image.open(path) as image:
                image.load()

        elif file_type == "xlsx":
            workbook = load_workbook(filename=str(path), read_only=True, data_only=True)
            try:
                if not workbook.sheetnames:
                    raise ValueError("Excel file has no sheets")
                for worksheet in workbook.worksheets:
                    for row in worksheet.iter_rows():
                        for cell in row:
                            _ = cell.value
            finally:
                workbook.close()

        return {"is_valid": True, "status": "valid_format", "file_type": file_type}

    except Exception as error:
        # Log internally; return safe status (no str(error) to caller)
        logger.warning("Format validation failed for %s: %s", file_type, error)
        return {"is_valid": False, "status": "invalid_format", "file_type": file_type}


def _ocr_image(path_or_image, lang="ara+eng"):
    """OCR helper — accepts path or PIL image. Returns stripped text."""
    return pytesseract.image_to_string(path_or_image, lang=lang).strip()


_ARABIC_LETTER = "ؠ-يٮ-ۓۺ-ۼ"
_ARABIC_RE = re.compile(f"[{_ARABIC_LETTER}]")
_LATIN_RE = re.compile("[A-Za-zÀ-ſ]")
# Signs that the text layer of a page cannot be trusted for Arabic:
_GARBLED_PATTERNS = (
    # a lam-alef ligature read backwards: "الأقل" -> "األقل", "الإجازات" -> "اإلجازات"
    re.compile("ا[آأإ]"),
    # a glyph mapped to an unrelated character inside an Arabic word (broken ToUnicode table)
    re.compile(f"[{_ARABIC_LETTER}][ƀ-˿-�\x00-\x08\x0b-\x1f]"
               f"|[ƀ-˿-�\x00-\x08\x0b-\x1f][{_ARABIC_LETTER}]"),
    # letters stored in display order: a word cannot start with taa marbuta or alef maqsura
    re.compile(f"(?<![{_ARABIC_LETTER}])[ةى][{_ARABIC_LETTER}]"),
)
OCR_FALLBACK_DPI = 300


def _normalize_arabic_forms(text):
    """Map Arabic presentation forms (contextual glyph codes) back to ordinary letters, and no-break spaces to plain
    ones: both look the same on screen but do not match what people type, so search would miss them."""
    return "".join(
        unicodedata.normalize("NFKC", c) if "ﭐ" <= c <= "﷿" or "ﹰ" <= c <= "﻿" else c
        for c in text
    ).replace(" ", " ").replace(" ", " ")


def _is_rtl(text):
    return len(_ARABIC_RE.findall(text)) > len(_LATIN_RE.findall(text))


def _pdf_page_text(page):
    """Text of a page in reading order, also for right-to-left lines.

    MuPDF keeps the words of each of its lines in logical order, but a sorted extraction joins lines that share a
    baseline from left to right. When a PDF draws each Arabic word separately, that reverses the words. Lines on one
    baseline are therefore joined right to left when the row is mostly Arabic."""
    lines = {}
    for x0, y0, x1, y1, word, block, line, _ in page.get_text("words"):
        entry = lines.setdefault((block, line), [x0, y0, x1, y1, []])
        entry[0], entry[1] = min(entry[0], x0), min(entry[1], y0)
        entry[2], entry[3] = max(entry[2], x1), max(entry[3], y1)
        entry[4].append(_normalize_arabic_forms(word))
    rows = []
    for x0, y0, x1, y1, words in sorted(lines.values(), key=lambda e: (e[1] + e[3]) / 2):
        centre = (y0 + y1) / 2
        if rows and rows[-1]["top"] <= centre <= rows[-1]["bottom"]:
            rows[-1]["lines"].append((x0, x1, " ".join(words)))
        else:
            rows.append({"top": y0, "bottom": y1, "lines": [(x0, x1, " ".join(words))]})
    out = []
    for row in rows:
        joined = " ".join(t for _, _, t in row["lines"])
        rtl = _is_rtl(joined)
        ordered = sorted(row["lines"], key=lambda l: -l[1] if rtl else l[0])
        out.append(" ".join(t for _, _, t in ordered))
    return "\n".join(out).strip()


def _looks_garbled(text):
    """True when the extracted text of a page shows signs of a broken Arabic text layer."""
    return any(p.search(text) for p in _GARBLED_PATTERNS)


def _ocr_page(page, dpi):
    import io

    pix = page.get_pixmap(dpi=dpi)
    return _ocr_image(Image.open(io.BytesIO(pix.tobytes("png"))))


def _extract_pdf(path):
    """PDF extraction with OCR fallback for scanned pages, mixed pages and unreadable text layers.

    - Scanned page (no text): OCR the whole page.
    - Text layer that looks garbled (Arabic read backwards or mapped to wrong characters): OCR the whole page
      instead, at a higher resolution.
    - Mixed page (text + images): append OCR of page images with [OCR] tag.
    - Text-only page: use text directly.

    Each page records how its text was obtained in ``extraction_method``.
    """
    pages = []
    all_text = []

    with pymupdf.open(str(path)) as doc:
        for page_index, page in enumerate(doc):
            page_num = page_index + 1
            text = _pdf_page_text(page)
            images = page.get_images(full=True)
            method = "text"

            if text and _looks_garbled(text):
                try:
                    ocr_text = _ocr_page(page, OCR_FALLBACK_DPI)
                    if ocr_text:
                        text, method, images = ocr_text, "ocr_fallback", []
                    else:
                        logger.warning("PDF page %d looks garbled and OCR found nothing", page_num)
                except Exception as e:
                    logger.warning("OCR fallback failed for PDF page %d: %s", page_num, e)

            if not text or images:
                # OCR: scanned page (no text) OR mixed (text + images)
                try:
                    ocr_text = _ocr_page(page, 150)
                    if ocr_text:
                        if text:
                            # Mixed: keep original text + append OCR (tagged)
                            text = f"{text}\n[OCR]:\n{ocr_text}"
                            method = "text+ocr"
                        else:
                            # Scanned: OCR only
                            text = ocr_text
                            method = "ocr"
                except Exception as e:
                    logger.warning(
                        "OCR failed for PDF page %d: %s", page_num, e
                    )

            if text:
                pages.append({"page_number": page_num, "text": text, "extraction_method": method})
                all_text.append(text)

    return {
        "status": "extracted" if all_text else "no_text_extracted",
        "original_text": "\n".join(all_text),
        "pages": pages,
    }


def _extract_docx(path):
    document = Document(str(path))
    text_parts = []
    for item in document.iter_inner_content():
        if hasattr(item, "rows"):
            table_md = []
            for row in item.rows:
                cells = [cell.text.strip() for cell in row.cells]
                table_md.append("| " + " | ".join(cells) + " |")
            if table_md:
                header_sep = "|" + "|".join(["---"] * len(item.rows[0].cells)) + "|"
                table_md.insert(1, header_sep)
            text_parts.append("\n".join(table_md))
        else:
            text_parts.append(item.text)

    full_text = "\n".join(text_parts)
    return {
        "status": "extracted" if full_text.strip() else "no_text_extracted",
        "original_text": full_text,
        "pages": [{"page_number": 1, "text": full_text}],
    }


def _extract_pptx(path):
    prs = Presentation(str(path))
    slides_data = []
    all_text = []
    for slide_num, slide in enumerate(prs.slides, start=1):
        slide_texts = []
        for shape in slide.shapes:
            if hasattr(shape, "text") and shape.text.strip():
                slide_texts.append(shape.text.strip())
            elif shape.shape_type == 13:  # PICTURE
                temp_path = None
                try:
                    image = shape.image
                    temp_path = f"temp_pptx_{uuid.uuid4()}.png"
                    with open(temp_path, "wb") as f:
                        f.write(image.blob)
                    ocr_text = _ocr_image(Image.open(temp_path))
                    if ocr_text:
                        slide_texts.append(f"[صورة]: {ocr_text}")
                except Exception as e:
                    logger.warning("OCR failed for PPTX slide %d: %s", slide_num, e)
                finally:
                    if temp_path and os.path.exists(temp_path):
                        try:
                            os.remove(temp_path)
                        except OSError:
                            pass

        slide_full_text = "\n".join(slide_texts)
        if slide_full_text.strip():
            slides_data.append({"page_number": slide_num, "text": slide_full_text})
            all_text.append(f"--- Slide {slide_num} ---\n{slide_full_text}")

    return {
        "status": "extracted" if all_text else "no_text_extracted",
        "original_text": "\n\n".join(all_text),
        "pages": slides_data,
    }


def _extract_markdown(path):
    text = path.read_text(encoding="utf-8-sig")
    return {
        "status": "extracted" if text.strip() else "no_text_extracted",
        "original_text": text,
        "pages": [{"page_number": 1, "text": text}],
    }


def _extract_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.reader(file, strict=True)
        rows = list(reader)
    text = "\n".join(",".join(row) for row in rows)
    return {
        "status": "extracted" if text.strip() else "no_text_extracted",
        "original_text": text,
        "pages": [{"page_number": 1, "text": text}],
    }


_FORMULA_CALL = re.compile(r"^=\s*(SUM|AVERAGE|MIN|MAX|COUNT)\(([A-Z0-9:$,\s]+)\)\s*$", re.IGNORECASE)
_FORMULA_REF = re.compile(r"^=\s*\$?([A-Z]{1,3})\$?(\d+)\s*$", re.IGNORECASE)


def _formula_value(sheet, formula, seen=()):
    """The value of a simple formula whose result was never saved (files written by scripts or some exports):
    SUM/AVERAGE/MIN/MAX/COUNT over cells and ranges of the same sheet, or a single cell reference. Anything else is
    None, and the caller marks the cell as not computed rather than leaving it silently empty."""
    from openpyxl.utils import range_boundaries
    if formula in seen or len(seen) > 20:
        return None

    unknown = object()

    def cell(col, row):
        value = sheet.get((col, row))
        if isinstance(value, str) and value.startswith("="):
            computed = _formula_value(sheet, value, seen + (formula,))
            return unknown if computed is None else computed
        return value

    ref = _FORMULA_REF.match(formula)
    if ref:
        from openpyxl.utils import column_index_from_string
        value = cell(column_index_from_string(ref.group(1).upper()), int(ref.group(2)))
        return None if value is unknown else value
    call = _FORMULA_CALL.match(formula)
    if not call:
        return None
    numbers = []
    for part in call.group(2).replace("$", "").split(","):
        part = part.strip()
        if not part:
            continue
        min_col, min_row, max_col, max_row = range_boundaries(part if ":" in part else f"{part}:{part}")
        for c in range(min_col, max_col + 1):
            for r in range(min_row, max_row + 1):
                value = cell(c, r)
                if value is unknown:
                    return None  # a total over a cell we cannot compute would be wrong, not just incomplete
                if isinstance(value, bool):
                    continue
                if isinstance(value, (int, float)):
                    numbers.append(value)
                elif value is not None and call.group(1).upper() != "COUNT":
                    if not isinstance(value, str) or value.strip():
                        return None  # text or an uncomputable formula inside the range: no guessing
    name = call.group(1).upper()
    if name == "COUNT":
        return len(numbers)
    if not numbers:
        return 0 if name == "SUM" else None
    result = {"SUM": sum, "MIN": min, "MAX": max}.get(name, lambda n: sum(n) / len(n))(numbers)
    return int(result) if isinstance(result, float) and result.is_integer() else result


def _extract_xlsx(path):
    """Cell values as saved. A formula with no saved result is computed when simple, else shown as not computed."""
    workbook = load_workbook(str(path), read_only=True, data_only=True)
    formulas = load_workbook(str(path), read_only=True, data_only=False)
    sheets = []
    all_text = []
    try:
        for sheet_index, (worksheet, raw) in enumerate(zip(workbook.worksheets, formulas.worksheets), start=1):
            cached = [list(row) for row in worksheet.iter_rows(values_only=True)]
            written = [list(row) for row in raw.iter_rows(values_only=True)]
            grid = {}
            for r, row in enumerate(written, start=1):
                for c, value in enumerate(row, start=1):
                    saved = cached[r - 1][c - 1] if r - 1 < len(cached) and c - 1 < len(cached[r - 1]) else None
                    grid[(c, r)] = saved if saved is not None else value
            rows = []
            for r, row in enumerate(written, start=1):
                values = []
                for c in range(1, len(row) + 1):
                    value = grid.get((c, r))
                    if isinstance(value, str) and value.startswith("="):
                        computed = _formula_value(grid, value)
                        value = computed if computed is not None else f"[صيغة غير محسوبة: {value}]"
                    values.append(str(value) if value is not None else "")
                rows.append(values)
                all_text.append(" | ".join(values))
            sheets.append({
                "page_number": sheet_index,
                "text": "\n".join(" | ".join(row) for row in rows),
            })
    finally:
        workbook.close()
        formulas.close()

    return {
        "status": "extracted" if all_text else "no_text_extracted",
        "original_text": "\n".join(all_text),
        "pages": sheets,
    }


def _extract_image(path):
    try:
        ocr_text = _ocr_image(Image.open(path))
        if ocr_text:
            return {
                "status": "extracted",
                "original_text": ocr_text,
                "pages": [{"page_number": 1, "text": ocr_text}],
            }
        return {
            "status": "no_text_extracted",
            "original_text": "",
            "pages": [],
        }
    except Exception as e:
        logger.warning("Image OCR failed: %s", e)
        return {
            "status": "no_text_extraction_without_ocr",
            "original_text": "",
            "pages": [],
        }


_EXTRACTORS = {
    "pdf": _extract_pdf,
    "docx": _extract_docx,
    "pptx": _extract_pptx,
    "markdown": _extract_markdown,
    "csv": _extract_csv,
    "xlsx": _extract_xlsx,
    "png": _extract_image,
    "jpeg": _extract_image,
}


def extract_content(file_path, file_type):
    extractor = _EXTRACTORS.get(file_type)
    if extractor is None:
        raise ValueError(f"No extractor available for: {file_type}")
    return extractor(Path(file_path))


def process_file(file_path):
    detection = detect_file(file_path)
    type_validation = validate_file(detection["extension"], detection["file_type"])
    if not type_validation["is_supported"]:
        return {"status": "rejected", "reason": type_validation["status"]}

    format_validation = validate_format(file_path, detection["file_type"])
    if not format_validation["is_valid"]:
        return {"status": "rejected", "reason": format_validation["status"]}

    try:
        extraction = extract_content(file_path, detection["file_type"])
    except Exception as error:
        logger.exception("Extraction failed for %s", detection["file_name"])
        return {
            "status": "extraction_failed",
            "file_name": detection["file_name"],
        }

    # ✅ Reject empty extraction (prevent false success)
    extracted_text = (extraction.get("original_text") or "").strip()
    if not extracted_text:
        return {
            "status": "rejected",
            "reason": "empty_extraction",
            "file_name": detection["file_name"],
            "file_type": detection["file_type"],
        }

    return {
        "status": "accepted",
        "file_name": detection["file_name"],
        "file_type": detection["file_type"],
        "mime_type": detection["mime_type"],
        "confidence": detection["confidence"],
        "extraction": extraction,
    }