"""Arabic PDFs: reading order of right-to-left lines and OCR fallback for a garbled text layer."""
import shutil
import subprocess
from pathlib import Path

import pymupdf
import pytest
from arabic_reshaper import reshape
from bidi.algorithm import get_display

from app.documents import file_processor
from app.documents.file_processor import _looks_garbled, _normalize_arabic_forms, process_file

POC_DIR = Path(__file__).resolve().parents[2] / "poc" / "phase1" / "documents"
TITLE = "سياسة الإجازات السنوية"
FONTS = ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/arial.ttf")


def _arabic_font():
    for font in FONTS:
        if Path(font).is_file():
            return font
    pytest.skip("no font with Arabic glyphs available")


def _tesseract_arabic():
    if not shutil.which(file_processor.pytesseract.pytesseract.tesseract_cmd):
        return False
    langs = subprocess.run([file_processor.pytesseract.pytesseract.tesseract_cmd, "--list-langs"],
                           capture_output=True, text=True).stdout.split()
    return "ara" in langs


needs_ocr = pytest.mark.skipif(not _tesseract_arabic(), reason="tesseract with Arabic data is not installed")


def _words_drawn_separately(tmp_path, words, rtl):
    """One text object per word, as some PDF producers write Arabic: a sorted extraction reverses such lines."""
    font = _arabic_font()
    measure = pymupdf.Font(fontfile=font)
    doc = pymupdf.open()
    page = doc.new_page()
    x = 500 if rtl else 60
    for word in words:
        word = get_display(reshape(word))  # shaped glyphs in drawing order, as PDF producers write them
        width = measure.text_length(word, fontsize=18)
        if rtl:
            x -= width
        page.insert_text((x, 100), word, fontfile=font, fontname="f0", fontsize=18)
        x = x - 10 if rtl else x + width + 10
    path = tmp_path / "words.pdf"
    doc.save(str(path))
    doc.close()
    return path


@pytest.mark.parametrize("text", [
    "سياسة اإلجازات السنوية",          # lam-alef read backwards (الإجازات)
    "على األقل يومان",                  # lam-alef read backwards (الأقل)
    "ا\u01c4دوام من 08:00",             # glyph mapped to an unrelated character
    "ةسايس تازاجإلا",                   # letters stored in display order
    "سياسة\x0cالدوام",                  # control character inside Arabic text
])
def test_garbled_arabic_is_detected(text):
    assert _looks_garbled(text)


@pytest.mark.parametrize("text", [
    "سياسة الإجازات السنوية: يحق للموظف 30 يومًا على الأقل.",
    "إلى إلغاء الطلب وآلية الاعتماد في الإدارة",
    "Annual leave policy (v2) — 30 days",
    "مدة السماح 10 دقائق.\nبيانات اصطناعية للاختبار فقط",
])
def test_correct_text_is_not_flagged(text):
    assert not _looks_garbled(text)


def test_presentation_forms_become_ordinary_letters():
    assert _normalize_arabic_forms("ﺳﻴﺎﺳﺔ ﺍﻹﺟﺎﺯﺍﺕ ﺍﻟﺴﻨﻮﻳﺔ") == TITLE
    assert _normalize_arabic_forms("ا\u01c4دوام ﬁ") == "ا\u01c4دوام ﬁ"  # only Arabic forms are touched


def test_arabic_words_drawn_separately_keep_reading_order(tmp_path):
    path = _words_drawn_separately(tmp_path, TITLE.split(), rtl=True)
    with pymupdf.open(str(path)) as doc:
        old = _normalize_arabic_forms(doc[0].get_text("text", sort=True))
        assert old.split() == TITLE.split()[::-1]  # the old extraction reversed the words
    result = process_file(str(path))
    assert result["status"] == "accepted"
    page = result["extraction"]["pages"][0]
    assert (page["text"], page["extraction_method"]) == (TITLE, "text")


def test_latin_words_drawn_separately_stay_left_to_right(tmp_path):
    path = _words_drawn_separately(tmp_path, ["Annual", "leave", "policy"], rtl=False)
    page = process_file(str(path))["extraction"]["pages"][0]
    assert (page["text"], page["extraction_method"]) == ("Annual leave policy", "text")


def test_garbled_page_is_replaced_by_ocr(tmp_path, monkeypatch):
    path = _words_drawn_separately(tmp_path, TITLE.split(), rtl=True)
    monkeypatch.setattr(file_processor, "_pdf_page_text", lambda page: "سياسة اإلجازات السنوية")
    calls = []
    monkeypatch.setattr(file_processor, "_ocr_page", lambda page, dpi, config="": calls.append((dpi, config)) or TITLE)
    page = process_file(str(path))["extraction"]["pages"][0]
    assert (page["text"], page["extraction_method"]) == (TITLE, "ocr_fallback")
    assert calls == [(file_processor.OCR_FALLBACK_DPI, "")]  # complete on the first reading


def test_ocr_that_drops_lines_is_retried_with_other_layouts(tmp_path, monkeypatch):
    path = _words_drawn_separately(tmp_path, TITLE.split(), rtl=True)
    layer = "سياسة اإلجازات السنوية\nبيانات اصطناعية للاختبار فقط"
    monkeypatch.setattr(file_processor, "_pdf_page_text", lambda page: layer)
    readings = {"": TITLE, "--psm 4": TITLE + "\nبيانات", "--psm 6": TITLE + "\nبيانات اصطناعية للاختبار فقط"}
    calls = []
    monkeypatch.setattr(file_processor, "_ocr_page", lambda page, dpi, config="": calls.append(config) or readings[config])
    page = process_file(str(path))["extraction"]["pages"][0]
    assert (page["text"], page["extraction_method"]) == (readings["--psm 6"], "ocr_fallback")
    assert calls == ["", "--psm 4", "--psm 6"]


def test_garbled_page_keeps_text_when_ocr_finds_nothing(tmp_path, monkeypatch):
    path = _words_drawn_separately(tmp_path, TITLE.split(), rtl=True)
    monkeypatch.setattr(file_processor, "_pdf_page_text", lambda page: "سياسة اإلجازات السنوية")
    monkeypatch.setattr(file_processor, "_ocr_page", lambda page, dpi, config="": "")
    page = process_file(str(path))["extraction"]["pages"][0]
    assert (page["text"], page["extraction_method"]) == ("سياسة اإلجازات السنوية", "text")


@needs_ocr
@pytest.mark.parametrize("name, words", [
    ("D1-v1.pdf", ("سياسة", "الدوام", "القديمة", "16:00", "بيانات", "للاختبار")),
    ("D6.pdf", ("سياسة", "العمل", "عن", "بعد", "بيانات", "للاختبار")),
])
def test_sample_pdfs_with_broken_glyph_maps_are_read_by_ocr(name, words):
    pages = process_file(str(POC_DIR / name))["extraction"]["pages"]
    assert pages[0]["extraction_method"] == "ocr_fallback"
    assert all(word in pages[0]["text"] for word in words), pages[0]["text"]
    assert not _looks_garbled(pages[0]["text"])
