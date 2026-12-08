"""Local trial environment with six synthetic personas. Development only.

    python sandbox/sandbox.py setup    create the private virtualenv and install packages
    python sandbox/sandbox.py up       start a dedicated PostgreSQL (pgvector) container and build the databases
    python sandbox/sandbox.py serve    run the API on 127.0.0.1:8000 with stand-ins for the AI models
    python sandbox/sandbox.py serve-live  the same, but answers come from OpenAI (key in
                                          .local/sandbox/current/private/openai-key.txt; synthetic documents only)
    python sandbox/sandbox.py seed     (API running) set the usage policy and publish sample documents
    python sandbox/sandbox.py check    (API running) verify what each persona can and cannot do
    python sandbox/sandbox.py provision  activate departments created from the admin screens
    python sandbox/sandbox.py heads    give an existing environment's departments their head personas
    python sandbox/sandbox.py migrate  bring an existing environment's conversation store to the latest migration
    python sandbox/sandbox.py down     stop the container (its data is kept)
    python sandbox/sandbox.py new      set the current environment aside so the next `up` starts fresh

Everything private (passwords, connection files, uploads) lives under .local/sandbox, which Git ignores.
Nothing here reads Backend/.env or touches any existing database, container or volume.
"""
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import time

# Windows Smart App Control can block SQLAlchemy's compiled extensions ("An Application Control policy has blocked
# this file"), which stops the API from starting. SQLAlchemy's own pure-Python mode avoids loading them; it is
# slightly slower and changes no security setting. Set before any SQLAlchemy import, and inherited by child processes.
os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT_RUNTIME", "1")

REPO =Path(__file__).resolve().parents[1]
BACKEND = REPO / "Backend"
HOME = REPO / ".local" / "sandbox"
STATE = HOME / "current"
VENV = REPO / ".local" / "sandbox-venv"
VENV_PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
# Same pinned image as poc/phase2/compose.yml.
IMAGE = "pgvector/pgvector:pg17@sha256:7d0a41464797aeb9862dfdc0bbf1526b82cfd324cdd8036df19e3545f4a9ccb8"
DB_PORT = 55432
API_PORT = int(os.environ.get("SANDBOX_API_PORT", "8000"))  # another port lets a new API run beside an old one
API = f"http://127.0.0.1:{API_PORT}"
CENTRAL = "sandbox_central"
EXTRA_PACKAGES = ["openai", "pgvector==0.5.1", "python-multipart==0.0.33", "openpyxl", "magika", "pymupdf", "pillow",
                  "python-docx", "python-pptx", "pytesseract"]

PERSONAS = {
    "admin": ("أدمن المنصة", "admin@sandbox.test"),
    "hr_manager": ("رئيسة الموارد البشرية", "manager.hr@sandbox.test"),
    "hr_employee": ("موظف الموارد البشرية", "employee.hr@sandbox.test"),
    "finance_manager": ("رئيس المالية", "manager.finance@sandbox.test"),
    "finance_employee": ("موظف المالية", "employee.finance@sandbox.test"),
    "disabled": ("موظف معطّل", "disabled@sandbox.test"),
}
DEPARTMENTS = {"hr": "الموارد البشرية", "finance": "المالية"}


def say(message):
    print(message, flush=True)


def run(*command, **options):
    return subprocess.run(command, check=True, **options)


def read(name):
    return json.loads((STATE / name).read_text(encoding="utf-8"))


def write(name, value):
    path = STATE / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")


def in_venv():
    """Re-run the current command with the sandbox's own interpreter."""
    if Path(sys.prefix).resolve() != VENV.resolve():
        if not VENV_PYTHON.exists():
            raise SystemExit("Run `python sandbox/sandbox.py setup` first")
        raise SystemExit(subprocess.run([str(VENV_PYTHON), __file__, *sys.argv[1:]]).returncode)


# ---------------------------------------------------------------- setup

def setup():
    if not VENV_PYTHON.exists():
        run(sys.executable, "-m", "venv", str(VENV))
    lines = (BACKEND / "requirements.txt").read_text(encoding="utf-8").splitlines()
    core = [line for line in lines[:lines.index("markitdown[all]")] if line and not line.startswith("#")]
    HOME.mkdir(parents=True, exist_ok=True)
    requirements = HOME / "requirements.txt"
    requirements.write_text("\n".join(core + EXTRA_PACKAGES) + "\n", encoding="utf-8")
    run(str(VENV_PYTHON), "-m", "pip", "install", "--disable-pip-version-check", "-r", str(requirements))
    say("Packages installed in .local/sandbox-venv")


# ---------------------------------------------------------------- database

def container_exists(name):
    return bool(subprocess.run(["docker", "ps", "-aq", "--filter", f"name=^{name}$"],
                               capture_output=True, text=True, check=True).stdout.strip())


def start_container(info):
    if container_exists(info["container"]):
        run("docker", "start", info["container"], stdout=subprocess.DEVNULL)
        return
    env_file = STATE / "postgres.env"
    env_file.write_text(f"POSTGRES_USER=sandbox_admin\nPOSTGRES_PASSWORD={info['admin_password']}\n"
                        f"POSTGRES_DB={CENTRAL}\n", encoding="utf-8")
    run("docker", "run", "-d", "--name", info["container"], "--env-file", str(env_file),
        "-p", f"127.0.0.1:{DB_PORT}:5432", IMAGE, stdout=subprocess.DEVNULL)


def url(user, password, database):
    from sqlalchemy.engine import URL
    return URL.create("postgresql+psycopg", username=user, password=password, host="127.0.0.1",
                      port=DB_PORT, database=database)


def text_url(value):
    return value.render_as_string(hide_password=False)


def wait_for_database(info):
    import psycopg
    for _ in range(90):
        try:
            psycopg.connect(host="127.0.0.1", port=DB_PORT, user="sandbox_admin", password=info["admin_password"],
                            dbname=CENTRAL, connect_timeout=3).close()
            return
        except psycopg.OperationalError:
            time.sleep(1)
    raise SystemExit("PostgreSQL did not become ready")


def backend_imports():
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"  # never read the developer's private Backend/.env
    sys.path.insert(0, str(BACKEND))


def up():
    in_venv()
    fresh = not (STATE / "info.json").exists()
    if fresh:
        run_id = secrets.token_hex(4)
        write("info.json", {"run": run_id, "container": f"ai-sandbox-pg-{run_id}",
                            "admin_password": secrets.token_urlsafe(24), "ready": False})
    info = read("info.json")
    start_container(info)
    wait_for_database(info)
    if info["ready"]:
        say("Environment already built; the database is running.")
        return
    if not fresh:
        raise SystemExit("A previous build did not finish. Run `new`, then `up` again.")
    bootstrap(info)
    info["ready"] = True
    write("info.json", info)
    say("Environment ready. Accounts: .local/sandbox/current/accounts.json")
    say("Next: `serve` in one terminal, then `seed` and `check` in another.")


def bootstrap(info):
    backend_imports()
    from alembic import command
    from alembic.config import Config
    import psycopg
    from psycopg import sql
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    admin_url = url("sandbox_admin", info["admin_password"], CENTRAL)
    admin = create_engine(admin_url, hide_parameters=True)

    def connect(database=CENTRAL):
        return psycopg.connect(host="127.0.0.1", port=DB_PORT, user="sandbox_admin",
                               password=info["admin_password"], dbname=database, autocommit=True)

    say("1/5 central database")
    api_password = secrets.token_urlsafe(24)
    with connect() as c:
        c.execute(sql.SQL("CREATE ROLE sandbox_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION "
                          "NOBYPASSRLS PASSWORD {}").format(sql.Literal(api_password)))
        for database in (CENTRAL, "postgres", "template1"):
            c.execute(sql.SQL("REVOKE ALL ON DATABASE {} FROM PUBLIC").format(sql.Identifier(database)))
        c.execute("GRANT CONNECT ON DATABASE sandbox_central TO sandbox_api")
    write("private/migration-url.json", {"url": text_url(admin_url)})
    os.environ["CENTRAL_MIGRATION_DATABASE_URL_FILE"] = str(STATE / "private/migration-url.json")
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    command.upgrade(config, "head")

    say("2/5 roles and personas")
    from app.auth.enroll import set_password
    from app.models import Permission, Role, RoleAssignment, RolePermission, User
    from app.role_policies.service import ALLOWED

    everything = sorted(set().union(*ALLOWED.values()) | {"users:manage", "departments:manage", "documents:delete",
                                                          "handoffs:audit"})
    grants = {"Admin": everything, **{name: sorted(codes) for name, codes in ALLOWED.items()}}
    ids, passwords = {}, {key: secrets.token_urlsafe(15) for key in PERSONAS}
    with Session(admin) as session, session.begin():
        def one(model, where, **values):
            row = session.scalar(select(model).filter_by(**where))
            if row is None:
                row = model(**where, **values)
                session.add(row)
                session.flush()
            return row
        roles = {name: one(Role, {"name": name}, scope="global" if name == "Admin" else "department")
                 for name in grants}
        for name, codes in grants.items():
            for code in codes:
                permission = one(Permission, {"code": code})
                one(RolePermission, {"role_id": roles[name].id, "permission_id": permission.id})
        for key, (name, email) in PERSONAS.items():
            ids[key] = one(User, {"email": email}, name=name, status="active").id
        one(RoleAssignment, {"user_id": ids["admin"], "role_id": roles["Admin"].id, "department_id": None})
        role_ids = {name: role.id for name, role in roles.items()}
    with Session(admin) as session:
        for key, (_, email) in PERSONAS.items():
            set_password(session, email, passwords[key])
    write("accounts.json", {key: {"name": PERSONAS[key][0], "email": PERSONAS[key][1], "password": passwords[key]}
                            for key in PERSONAS})

    say("3/5 conversation and handoff store")
    store, owner = "sandbox_results", "sandbox_results_owner"
    store_password = secrets.token_urlsafe(24)
    with connect() as c:
        c.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(store)))
        c.execute(sql.SQL("CREATE ROLE {} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS")
                  .format(sql.Identifier(owner)))
        c.execute(sql.SQL("CREATE ROLE sandbox_results_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION "
                          "NOBYPASSRLS PASSWORD {}").format(sql.Literal(store_password)))
    store_admin = create_engine(admin_url.set(database=store), hide_parameters=True)
    with store_admin.begin() as c:
        c.exec_driver_sql(f'GRANT USAGE,CREATE ON SCHEMA public TO "{owner}"')
    config = Config(str(BACKEND / "result_store_alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "result_store_alembic"))
    with store_admin.begin() as c:
        c.exec_driver_sql(f'SET LOCAL ROLE "{owner}"')
        config.attributes.update(connection=c, expected_database=store, store_migration_approved=True)
        command.upgrade(config, "head")
    store_admin.dispose()
    with connect(store) as c:
        c.execute("REVOKE ALL ON DATABASE sandbox_results FROM PUBLIC")
        c.execute("GRANT CONNECT ON DATABASE sandbox_results TO sandbox_results_api")
        c.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
        c.execute("GRANT USAGE ON SCHEMA public TO sandbox_results_api")
        grant_results(c)
    write("private/results-url.json", {"url": text_url(url("sandbox_results_api", store_password, store))})

    say("4/5 departments, each in its own database")
    from app.departments.service import admin_create
    departments = {}
    with Session(admin, expire_on_commit=False) as session:
        for key, name in DEPARTMENTS.items():
            head = ids.get(f"{key}_manager")
            departments[key] = admin_create(session, ids["admin"], name, head).id
            session.commit()
    write("ids.json", {"users": ids, "departments": departments, "roles": role_ids})
    manifest = json.loads((BACKEND / "tenant-contract.json").read_text(encoding="utf-8"))
    manifest["ready"] = True  # this synthetic environment only; the repository file is not changed
    write("private/tenant-contract.json", manifest)
    provision_pending(info)

    say("5/5 memberships and the API's database rights")
    from app.users.service import grant_role, set_membership, set_status
    members = {"hr_employee": "hr", "finance_employee": "finance", "disabled": "hr"}
    with Session(admin, expire_on_commit=False) as session:
        for key, department in members.items():
            set_membership(session, ids["admin"], ids[key], departments[department], "active")
            session.commit()
            grant_role(session, ids["admin"], ids[key], role_ids["Employee"], departments[department])
            session.commit()
        set_status(session, ids["admin"], ids["disabled"], "inactive")
        session.commit()
    # Broader than a production grant on purpose: one sandbox API role. Password hashes stay read-only.
    with connect() as c:
        c.execute("GRANT USAGE ON SCHEMA public TO sandbox_api")
        c.execute("GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO sandbox_api")
        c.execute("GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO sandbox_api")
        c.execute("REVOKE INSERT,UPDATE,DELETE ON auth_development_credentials FROM sandbox_api")
        c.execute("GRANT EXECUTE ON FUNCTION auth_issue_password(varchar,varchar,varchar),"
                  "auth_choose_password(varchar,varchar,varchar) TO sandbox_api")
    write("private/api-url.json", {"url": text_url(url("sandbox_api", api_password, CENTRAL))})
    admin.dispose()


RESULT_TABLES = ("c06_results,c06_conversations,c06_turns,c06_question_intents,c06_handoffs,c06_handoff_events,"
                 "c06_handoff_messages,c06_handoff_reads,c06_handoff_access_log,c06_conversation_labels")


def grant_results(c):
    """The API's rights on the conversation store: read and insert only. Safe to repeat."""
    c.execute("GRANT SELECT ON c06_store_identity,c06_store_version,c06_result_sources TO sandbox_results_api")
    c.execute(f"GRANT SELECT,INSERT ON {RESULT_TABLES} TO sandbox_results_api")
    # department insights: aggregate counts for a head, computed inside the store (c06_0007)
    c.execute("GRANT EXECUTE ON FUNCTION c06_department_insights(text, timestamptz) TO sandbox_results_api")


def migrate():
    """Bring an existing environment's conversation store up to the latest migration, then re-grant."""
    in_venv()
    backend_imports()
    from alembic import command
    from alembic.config import Config
    import psycopg
    from sqlalchemy import create_engine
    info = read("info.json")
    if not info["ready"]:
        raise SystemExit("Run `up` first")
    start_container(info)
    wait_for_database(info)
    store, owner = "sandbox_results", "sandbox_results_owner"
    store_admin = create_engine(url("sandbox_admin", info["admin_password"], store), hide_parameters=True)
    config = Config(str(BACKEND / "result_store_alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "result_store_alembic"))
    with store_admin.begin() as c:
        c.exec_driver_sql(f'SET LOCAL ROLE "{owner}"')
        config.attributes.update(connection=c, expected_database=store, store_migration_approved=True)
        command.upgrade(config, "head")
    store_admin.dispose()
    with psycopg.connect(host="127.0.0.1", port=DB_PORT, user="sandbox_admin", password=info["admin_password"],
                         dbname=store, autocommit=True) as c:
        grant_results(c)
    say("Conversation store migrated. Restart `serve` to use it.")


def provision_pending(info):
    """Create the isolated database of every department still waiting for one."""
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session
    from app.credentials import CredentialStore
    from app.models import Department, DepartmentDatabase
    from app.provisioning.postgres import PostgresProvisioner, identities
    from app.provisioning.tenant_migrations import TenantMigrator
    from app.provisioning.worker import Worker

    admin_url = url("sandbox_admin", info["admin_password"], CENTRAL)
    engine = create_engine(admin_url, hide_parameters=True)
    store = CredentialStore(STATE / "private/tenants")
    provisioner = PostgresProvisioner(admin_url)
    migrator = TenantMigrator.from_contract(STATE / "private/tenant-contract.json")
    with Session(engine) as session:
        pending = session.execute(
            select(DepartmentDatabase.department_id, DepartmentDatabase.database_name, Department.name)
            .join(Department, Department.id == DepartmentDatabase.department_id)
            .where(DepartmentDatabase.status != "active", Department.archived_at.is_(None))).all()
    for department_id, database, name in pending:
        owner, app_role = identities(database, database.upper())
        credentials = store.ensure(database.upper(), app_role)
        provisioner.ensure_resources(database, owner, credentials, department_id)
        extension = create_engine(admin_url.set(database=database), hide_parameters=True)
        with extension.begin() as c:
            c.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS vector")
        extension.dispose()
        status = Worker(engine, provisioner, store, migrator).run(department_id, retry_failed=True)
        say(f"    {name}: {status}")
        if status != "active":
            raise SystemExit("Department provisioning failed")
    if not pending:
        say("    nothing to provision")
    engine.dispose()


def provision():
    in_venv()
    backend_imports()
    provision_pending(read("info.json"))


# ---------------------------------------------------------------- API with stand-in models

# The real model for `serve-live`, with its list prices in micro-USD per million tokens (input, cached input,
# output). Change both together if you change the model.
LIVE_MODEL = "gpt-4o-mini"
LIVE_PRICES = ("150000", "75000", "600000")
LIVE_KEY_FILE = "private/openai-key.txt"
# Optional, beside the key: another OpenAI-compatible provider (for example HUMAIN). Not a secret:
# {"name": "HUMAIN", "base_url": "https://...", "model": "...",
#  "prices": {"input": 150000, "cached_input": 75000, "output": 600000}}   micro-USD per million tokens
LIVE_PROVIDER_FILE = "private/llm.json"


def live_provider():
    """The provider `serve-live` calls: OpenAI by default, or the one described in LIVE_PROVIDER_FILE."""
    default = {"name": "OpenAI", "base_url": None, "model": LIVE_MODEL,
               "prices": dict(zip(("input", "cached_input", "output"), map(int, LIVE_PRICES)))}
    path = STATE / LIVE_PROVIDER_FILE
    if not path.exists():
        return default
    try:
        given = json.loads(path.read_text(encoding="utf-8"))
        prices = given["prices"]
        chosen = {"name": str(given.get("name") or "custom"), "base_url": str(given["base_url"]).rstrip("/"),
                  "model": str(given["model"]),
                  "prices": {k: int(prices[k]) for k in ("input", "output")}}
        if prices.get("cached_input") is not None:
            chosen["prices"]["cached_input"] = int(prices["cached_input"])
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise SystemExit(f"{path} is not valid ({error.__class__.__name__}): it needs base_url, model and "
                         "prices.input / prices.output in micro-USD per million tokens.")
    if not chosen["base_url"].startswith("https://") or not chosen["model"]:
        raise SystemExit(f"{path}: base_url must start with https:// and model must be set.")
    return chosen


def serve_live():
    """`serve`, but answers are written by a real OpenAI model. The key is read from a private file, never
    from the repository; the document search stays the sandbox's own. Synthetic documents only."""
    serve(live=True)


def serve(live=False):
    in_venv()
    info = read("info.json")
    if not info["ready"]:
        raise SystemExit("Run `up` first")
    start_container(info)
    wait_for_database(info)
    private = STATE / "private"
    os.environ.update({
        "APP_ENV": "development", "AUTH_MODE": "development_password", "AUTH_SESSION_SECONDS": "3600",
        "AUTH_LOGIN_ACCOUNT_LIMIT": "20", "AUTH_LOGIN_IP_LIMIT": "100",
        "DATABASE_URL_FILE": str(private / "api-url.json"),
        "C06_RESULT_STORE_URL_FILE": str(private / "results-url.json"),
        "DEPARTMENT_CREDENTIALS_DIR": str(private / "tenants"),
        "DB_HOST": "127.0.0.1", "DB_PORT": str(DB_PORT),
        # Accounting settings for the stand-in model below. No provider is ever called.
        "LLM_PROVIDER": "openai", "LLM_MODEL": "sandbox-stand-in", "LLM_PRICING_REVISION": "sandbox",
        "LLM_INPUT_MICRO_USD_PER_MILLION": "150000", "LLM_OUTPUT_MICRO_USD_PER_MILLION": "600000",
    })
    os.environ.pop("OPENAI_API_KEY", None)
    os.environ.pop("OPENAI_BASE_URL", None)
    os.environ.pop("LLM_CACHED_INPUT_MICRO_USD_PER_MILLION", None)
    if live:
        key_file = STATE / LIVE_KEY_FILE
        key = key_file.read_text(encoding="utf-8").strip() if key_file.exists() else ""
        if not key or any(c.isspace() for c in key):
            raise SystemExit(f"Put your API key, on one line, in {key_file} (it is never committed), then run again.")
        try:
            import openai  # noqa: F401
        except ImportError:
            raise SystemExit("The openai package is missing: run `python sandbox/sandbox.py setup` first.")
        provider = live_provider()
        prices = provider["prices"]
        os.environ.update({"OPENAI_API_KEY": key, "LLM_MODEL": provider["model"],
                           "LLM_PRICING_REVISION": f"{provider['name'].lower()}-list:{provider['model']}",
                           "LLM_INPUT_MICRO_USD_PER_MILLION": str(prices["input"]),
                           "LLM_OUTPUT_MICRO_USD_PER_MILLION": str(prices["output"])})
        if "cached_input" in prices:
            os.environ["LLM_CACHED_INPUT_MICRO_USD_PER_MILLION"] = str(prices["cached_input"])
        if provider["base_url"]:
            os.environ["OPENAI_BASE_URL"] = provider["base_url"]  # read by the OpenAI client
        del key
    backend_imports()
    work = STATE / "work"  # uploaded files are stored relative to the working directory
    work.mkdir(parents=True, exist_ok=True)
    os.chdir(work)
    import stand_ins
    stand_ins.install(real_answers=live)
    import uvicorn
    from app.main import app
    if live:
        say(f"API on {API}: answers from {provider['name']} {provider['model']} (charged to your key), sandbox search, synthetic "
            "documents only. Ctrl+C stops it.")
    else:
        say(f"API on {API} (stand-in models, synthetic data). Ctrl+C stops it.")
    uvicorn.run(app, host="127.0.0.1", port=API_PORT, proxy_headers=False)


# ---------------------------------------------------------------- lifecycle

def down():
    info = read("info.json")
    run("docker", "stop", info["container"], stdout=subprocess.DEVNULL)
    say("Database container stopped; its data is kept.")


def new():
    if not STATE.exists():
        say("No environment to set aside.")
        return
    info = read("info.json")
    if container_exists(info["container"]):
        run("docker", "stop", info["container"], stdout=subprocess.DEVNULL)
    kept = HOME / f"run-{info['run']}"
    STATE.rename(kept)
    say(f"Kept the old environment in {kept} and container {info['container']} (stopped). Run `up` for a new one.")


def heads():
    """Give each department its head from PERSONAS (`<key>_manager`) when it has none yet. Safe to repeat;
    for environments built before a head persona was added. New accounts' passwords go to accounts.json."""
    in_venv()
    backend_imports()
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session
    from app.auth.enroll import set_password
    from app.departments.models import CreationGrant
    from app.departments.service import bind_head
    from app.models import User

    info, ids, accounts = read("info.json"), read("ids.json"), read("accounts.json")
    engine = create_engine(url("sandbox_admin", info["admin_password"], CENTRAL), hide_parameters=True)
    for key, department_id in ids["departments"].items():
        persona = f"{key}_manager"
        if persona not in PERSONAS:
            continue
        name, email = PERSONAS[persona]
        with Session(engine) as session:
            owner = session.scalar(select(User.email).join(CreationGrant, CreationGrant.head_user_id == User.id)
                                   .where(CreationGrant.department_id == department_id))
        if owner and owner != email:
            say(f"    {DEPARTMENTS[key]}: already headed by {owner}; left as it is")
            continue
        with Session(engine, expire_on_commit=False) as session:
            user = session.scalar(select(User).filter_by(email=email))
            if user is None:
                user = User(email=email, name=name, status="active")
                session.add(user)
                session.commit()
            ids["users"][persona] = str(user.id)
        if persona not in accounts:
            password = secrets.token_urlsafe(15)
            with Session(engine) as session:
                set_password(session, email, password)
            accounts[persona] = {"name": name, "email": email, "password": password}
        with Session(engine) as session:
            bind_head(session, ids["users"]["admin"], department_id, ids["users"][persona])
            session.commit()
        say(f"    {DEPARTMENTS[key]}: {email}")
    write("ids.json", ids)
    write("accounts.json", accounts)
    engine.dispose()


def seed():
    in_venv()
    import scenarios
    scenarios.seed()


def check():
    in_venv()
    import scenarios
    scenarios.check()


COMMANDS = {"setup": setup, "up": up, "serve": serve, "serve-live": serve_live, "seed": seed, "check": check,
            "provision": provision, "heads": heads, "migrate": migrate, "down": down, "new": new}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in COMMANDS:
        raise SystemExit(__doc__)
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    COMMANDS[sys.argv[1]]()
