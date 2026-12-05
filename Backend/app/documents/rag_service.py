"""RAG service: chunking, embedding, retrieval, and answer generation.

⚠️ `process_and_store_chunks` does NOT commit — caller (router) owns transaction.
"""
import os
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.documents.models import DocumentChunk, Document

logger = logging.getLogger(__name__)

_embedding_model = None


def get_embedding_model():
    global _embedding_model
    if _embedding_model is None:
        logger.info("Loading embedding model (first use)...")
        from sentence_transformers import SentenceTransformer
        _embedding_model = SentenceTransformer(
            "Omartificial-Intelligence-Space/Arabic-Triplet-Matryoshka-V2"
        )
    return _embedding_model


PROVIDER = os.getenv("LLM_PROVIDER", "gemini")

_llm_client = None


def get_llm_client():
    """Lazy init — never called at import time."""
    global _llm_client
    if _llm_client is not None:
        return _llm_client

    if PROVIDER == "openai":
        from openai import OpenAI
        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise RuntimeError("OPENAI_API_KEY is not set")
        _llm_client = OpenAI(api_key=api_key)
    elif PROVIDER == "gemini":
        from google import genai
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        _llm_client = genai.Client(api_key=api_key)
    else:
        raise RuntimeError(f"Unsupported LLM_PROVIDER: {PROVIDER}")

    return _llm_client


def chunk_text(text: str, chunk_size: int = 500, overlap: int = 50) -> list[str]:
    if not text:
        return []
    chunks = []
    start = 0
    while start < len(text):
        chunks.append(text[start:start + chunk_size].strip())
        start += chunk_size - overlap
    return [c for c in chunks if c]


def process_and_store_chunks(
    db: Session,
    document_id: int,
    chunks: list,
    version_number: int = 1,
    pages: list | None = None,
):
    """
    Store chunks for a specific document version.

    ⚠️ Does NOT commit — caller (router) owns the transaction.
    Uses db.flush() only to assign IDs.

    If `pages` (list of {page_number, text}) is provided, chunks are
    attributed to their real page/slide/sheet. Otherwise, chunks are
    attributed to page 1 (legacy fallback).
    """
    model = get_embedding_model()

    if pages:
        for page in pages:
            page_num = page.get("page_number", 1)
            page_text = page.get("text", "")
            if not page_text.strip():
                continue
            page_chunks = chunk_text(page_text)
            for chunk in page_chunks:
                vector = model.encode(chunk).tolist()
                db.add(DocumentChunk(
                    document_id=document_id,
                    content=chunk,
                    embedding=vector,
                    page_number=page_num,
                    version_number=version_number,
                ))
    else:
        for chunk in chunks:
            vector = model.encode(chunk).tolist()
            db.add(DocumentChunk(
                document_id=document_id,
                content=chunk,
                embedding=vector,
                page_number=1,
                version_number=version_number,
            ))

    db.flush()  # ⚠️ flush only — no commit


def retrieve_relevant_chunks(db: Session, query: str, department_id: str, limit: int = 3, *, user_department_ids=(),
                             user_role_ids=(), with_distance: bool = False):
    """Retrieve chunks from CURRENT approved version only. with_distance adds each chunk's cosine distance."""
    if not user_department_ids:
        return []
    from app.documents.audience_service import audience_predicate
    model = get_embedding_model()
    query_vector = model.encode(query).tolist()
    distance = DocumentChunk.embedding.cosine_distance(query_vector)

    stmt = select(DocumentChunk, distance).join(
        Document, Document.id == DocumentChunk.document_id
    ).where(
        Document.department_id == department_id,
        Document.status == "approved",
        audience_predicate(user_department_ids, user_role_ids),
        DocumentChunk.version_number == Document.version,
    ).order_by(distance).limit(limit)

    results = db.execute(stmt).all()

    filtered_results = []
    for r, chunk_distance in results:
        if len(r.content.strip()) > 20:
            doc = db.query(Document).filter(Document.id == r.document_id).first()
            if doc:
                filtered_results.append({
                    "content": r.content,
                    "document_id": r.document_id,
                    "document_name": doc.filename,
                    "chunk_id": r.id,
                    "version": doc.version,
                    "version_number": r.version_number,
                    "page_number": r.page_number,
                    **({"distance": float(chunk_distance)} if with_distance else {}),
                })

    return filtered_results


def generate_answer(query: str, context: str) -> str:
    prompt = f"""أنت مساعد ذكي لشركة وادي مكة. أجب على السؤال بناءً على السياق المرفق فقط.
إذا لم تجد الإجابة في السياق، قل "لا أعرف" ولا تحاول التخمين.
إذا وجدت تعارضاً بين المصادر، اذكر التعارض بوضوح ولا تفضل أحدها.

السياق:
{context}

السؤال:
{query}
"""
    client = get_llm_client()
    try:
        if PROVIDER == "openai":
            response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}],
            )
            return response.choices[0].message.content
        else:
            response = client.models.generate_content(
                model="gemini-3.8-flash",
                contents=prompt,
            )
            return response.text
    except Exception:
        logger.exception("LLM provider error")
        raise


# Server-side cost estimation (micro-USD per 1K tokens).
# Gemini Flash: $0.075/1M input, $0.30/1M output.
# OpenAI GPT-4o-mini: $0.15/1M input, $0.60/1M output.

_COST_PER_1K_INPUT = {"gemini": 0.000075, "openai": 0.000150}
_COST_PER_1K_OUTPUT = {"gemini": 0.000300, "openai": 0.000600}


def estimate_cost_micro_usd(context: str, answer: str) -> int:
    """Server-computed cost in micro-USD (not accepted from client)."""
    input_tokens = max(len(context.split()), 1)
    output_tokens = max(len(answer.split()), 1)
    provider = (PROVIDER or "gemini").lower()
    input_cost = _COST_PER_1K_INPUT.get(provider, _COST_PER_1K_INPUT["gemini"])
    output_cost = _COST_PER_1K_OUTPUT.get(provider, _COST_PER_1K_OUTPUT["gemini"])
    micro_usd = int(
        (input_tokens / 1000) * input_cost * 1_000_000
        + (output_tokens / 1000) * output_cost * 1_000_000
    )
    return max(micro_usd, 1)