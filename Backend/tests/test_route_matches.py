"""Which departments count as holding an answer for a landing-page question."""
from app.documents.router import answering_departments


def test_only_departments_near_the_best_and_within_the_limit_match(monkeypatch):
    monkeypatch.delenv("ROUTE_MAX_DISTANCE", raising=False)
    monkeypatch.delenv("ROUTE_MARGIN", raising=False)
    assert answering_departments({"hr": 0.30, "legal": 0.35, "finance": 0.55}) == ["hr", "legal"]
    assert answering_departments({"hr": 0.30, "finance": 0.55}) == ["hr"]
    assert answering_departments({"hr": 0.80, "legal": 0.82}) == []
    monkeypatch.setenv("ROUTE_MARGIN", "0.3")
    assert answering_departments({"hr": 0.30, "finance": 0.55}) == ["hr", "finance"]
