"""Local replacements for the embedding model and the paid language model. Sandbox only.

They make the whole question flow work offline and predictably: a question that shares a meaningful word
with an approved document gets an answer quoting it; anything else gets "no answer", which offers the
handoff to a person. They say nothing about the quality of the real models.
"""
from hashlib import sha256
import re
import sys
import types

STOP = {"كم", "ما", "ماذا", "كيف", "هل", "متى", "اين", "من", "في", "على", "عن", "الى", "مع", "او", "ان",
        "هو", "هي", "هذا", "هذه", "بعد", "قبل", "كل", "لي", "شركه", "موظف", "قسم", "يوم", "ايام"}


def words(text):
    text = re.sub(r"[ً-ٟـ]", "", text)
    text = text.translate(str.maketrans("أإآىة", "اااىه")).replace("ى", "ي")
    found = (w[2:] if w.startswith("ال") and len(w) > 4 else w for w in re.findall(r"[\w]+", text.lower()))
    return {w for w in found if len(w) > 2 and w not in STOP}


class Vector(list):
    def tolist(self):
        return list(self)


class HashEmbedding:
    """Character trigrams hashed into 768 dimensions: similar wording gives similar vectors."""

    def encode(self, text):
        vector = [0.0] * 768
        vector[0] = 0.001  # never a zero vector: cosine distance needs a length
        joined = " ".join(sorted(words(text)))
        for i in range(max(0, len(joined) - 2)):
            vector[int.from_bytes(sha256(joined[i:i + 3].encode()).digest()[:4], "big") % 768] += 1.0
        length = sum(v * v for v in vector) ** 0.5
        return Vector(v / length for v in vector)


def without_pdf_if_blocked():
    """Windows Application Control may refuse PyMuPDF's native library. That block is respected, not worked
    around: the library stays unloaded, Word/Excel/PowerPoint files still work and PDFs are rejected."""
    try:
        import pymupdf  # noqa: F401
    except ImportError:
        stub = types.ModuleType("pymupdf")

        def refuse(*_args, **_kwargs):
            raise RuntimeError("PDF processing is unavailable on this machine")

        stub.open = refuse
        sys.modules["pymupdf"] = stub
        print("PDF processing unavailable (PyMuPDF is blocked by Windows); use .docx files.", flush=True)


def install(real_answers=False):
    """real_answers keeps the real OpenAI generator (serve-live); the embedding and search stay sandbox ones."""
    without_pdf_if_blocked()
    from app.documents import provider_accounting, rag_service
    from app.usage.processor import ProviderReceipt

    embedding = HashEmbedding()
    rag_service.get_embedding_model = lambda: embedding
    retrieve = rag_service.retrieve_relevant_chunks

    def relevant(db, query, department_id, **options):
        asked = words(query)
        # The real permission, audience and version filters run first; this only drops off-topic passages.
        return [c for c in retrieve(db, query, department_id, **options) if asked & words(c["content"])]

    def generate(settings, query, context, attempt_id, *, client=None):
        asked = words(query)
        sentences = [s.strip() for s in re.split(r"[\n.]+", context) if s.strip()]
        best = max(sentences, key=lambda s: len(asked & words(s)))
        receipt = ProviderReceipt("sandbox:" + sha256(attempt_id.encode()).hexdigest(),
                                  settings.cost(200, 60), 200, 60)
        return f"{best}. (إجابة تجريبية من بيئة الاختبار)", receipt

    rag_service.retrieve_relevant_chunks = relevant
    if not real_answers:
        provider_accounting.generate = generate
