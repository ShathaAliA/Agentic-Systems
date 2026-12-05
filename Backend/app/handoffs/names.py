"""Display names for handoff responses, read from Central. Names only: no email, role or status is exposed."""
from functools import wraps

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User

NAMED = {"requester_id": "requester_name", "assignee_id": "assignee_name",
         "author_id": "author_name", "actor_id": "actor_name"}


def add_names(central, result):
    """Add `<who>_name` next to every `<who>_id` in a response, with one Central query for the whole response."""
    found = []

    def walk(value):
        if isinstance(value, dict):
            found.append(value)
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(result)
    wanted = {item[key] for item in found for key in NAMED if item.get(key)}
    names = {}
    if wanted:
        with Session(central) as session:
            names = dict(session.execute(select(User.id, User.name).where(User.id.in_(wanted))).all())
    for item in found:
        for key, label in NAMED.items():
            if key in item:
                item[label] = names.get(item[key])
    return result


def named(method):
    """For methods of an object with a `central` engine. The lookup runs after the C06 transaction has ended."""
    @wraps(method)
    def call(self, *args, **kwargs):
        return add_names(self.central, method(self, *args, **kwargs))
    return call
