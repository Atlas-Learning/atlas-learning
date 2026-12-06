# Atlas Learning

Atlas Learning is a competency-based adaptive assessment platform for K-12 math. Instead of scoring a test, it measures a student's mastery of individual, fine-grained skills and explains *why* they're stuck — "blocked on X because prerequisite Y isn't mastered yet" — rather than just reporting a percentage.

The current build covers a full vertical: **fractions (grades 2–5, 32 micro-skills)**, bilingual **Arabic/English with native RTL support**.

## How it works

The system is split into three independent layers:

1. **Measurement engine** — an Elo-based adaptive engine estimates mastery per skill from student responses, and propagates confidence across a prerequisite graph (skill A depends on skill B). The engine is subject-agnostic: difficulty and content are pluggable, so the same core could drive a different subject vertical.
2. **Competency graph** — a neutral, curriculum-independent skill graph (DAG, cycle-validated) with weighted HARD/SOFT prerequisite edges. Curriculum frameworks (e.g. national standards) map onto this graph rather than defining it, so the measurement stays valid across curricula.
3. **Reporting & diagnosis** — turns raw mastery estimates into a trajectory and a causal diagnosis, surfaced through role-specific dashboards (see below).

## Features

- **Adaptive sessions** — skill selection and stopping rules driven by measurement confidence, server-side scoring.
- **Causal diagnosis & remediation** — pinpoints the actual blocking prerequisite behind a weak skill, not just "needs practice."
- **Item bank pipeline** — deterministic item generation with exact math validation, LLM-assisted difficulty calibration, an Arabic translation pipeline with automated fidelity gates, and a human review/quarantine workflow for anything that fails validation.
- **Bilingual by design** — Arabic/English content and UI, native RTL layout, not a bolt-on translation layer.
- **Role-based dashboards** — student, teacher (classroom gaps view), academic admin (school-wide report), parent, and IT admin, each scoped through server-verified RBAC (6 roles) with tenant isolation.
- **Roster integrations** — Google Workspace / Classroom, OneRoster (API and CSV), and a generic directory sync, so schools don't have to hand-manage rosters.
- **Multi-tenant foundation** — org → school → classroom → student hierarchy, append-only audit logging, and lifecycle management for student data (retention, deletion, holds).
- **Auth** — direct accounts with MFA and OIDC SSO.

## Stack

- **Backend**: FastAPI, SQLAlchemy 2.0, Alembic. Postgres in production, SQLite for dev/CI.
- **Frontend**: Next.js 14 (`04_code/web/`), TypeScript, Tailwind, Recharts.
- **Deployment**: Docker Compose (Caddy for TLS, Keycloak for auth), with a Terraform module for cloud provisioning.
- **CI**: GitHub Actions — full test suite against a real Postgres service, including a migration round-trip check (upgrade → downgrade → upgrade).

## Repository layout

```
CLAUDE.md        Repository invariants and commands
docs/            architecture/ (brief, audit, target, migration plan) · refonte/ (product redesign spec)
01_strategie/    Product framing (problem, personas, product design brief)
02_technique/    Technical design docs (data model, engine, pluggable-subject architecture)
03_referentiel/  The fractions competency framework (32 skills, prerequisites, item contexts)
04_code/         The application — see below
05_revue/        Internal review/sign-off working docs
```

### `04_code/` — the application

```
src/
  models/        SQLAlchemy models (competency graph, items, measurement, sessions, tenants, audit)
  graph/         DAG validation for the competency graph
  engine/        Elo update + confidence + propagation, adaptive selection, stopping rules
  items/         Item generation, difficulty, Arabic pipeline, review/quarantine
  restitution/   Aggregation, scaling, causal diagnosis, remediation
  rbac/          Auth (login/MFA/OIDC) and role-based authorization
  rostering/     Google/OneRoster/CSV directory sync
  compliance/    Data retention & deletion lifecycle
  licensing/, onboarding/, notify/, llm/
  api/           FastAPI app
scripts/         Seeding, bank generation/translation/validation, cohort simulation, staff onboarding
demo/            `seed_demo_school.py` — six weeks of weekly loop for two schools (`make demo-reset`)
web/             Next.js frontend (student / teacher / admin / parent / IT admin)
tests/           Test suite
```

## Running it locally

From `04_code/`:

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt pytest
make demo-reset                                # schema + competency graph + bank + six weeks of demo loop (SQLite)
make test                                      # run the test suite
OIDC_DEV_LOGIN=1 .venv/bin/python -m uvicorn src.api.app:app --port 8000   # API, with the dev SSO simulator
cd web && npm install && npm run dev           # frontend, on :3000
```

Authentication is SSO-only (OIDC). In development, `OIDC_DEV_LOGIN=1` enables `POST /dev/login {"email"}` for the demo accounts printed by `make demo-reset` (`prof@demo.atlas`, `admin@demo.atlas`, `ops@atlas.io`, `eleve01@demo.atlas`, …).

For a production-like Postgres setup, set `DATABASE_URL=postgresql+psycopg://…` before running the same commands. See `04_code/deploy/` for a self-hosted Docker Compose stack.

## Status

The vertical is implemented and covered by tests (590+ passing, 1 skipped; run `make test` for the current count). The engine, deterministic bilingual item bank, adaptive sessions, the weekly teacher loop (check-in → plan → mini-lesson → re-check → proof), reporting/diagnosis, RBAC (10 roles), curriculum import and roster integrations all run end-to-end against the demo dataset produced by `make demo-reset`.

Two specs drive current work: the product redesign in `docs/refonte/` and the architecture brief and migration plan in `docs/architecture/` (event journal, immutable published items, API contracts, read-only MCP server). Repository conventions and invariants are in `CLAUDE.md`.

The architecture (pluggable subject difficulty, curriculum-agnostic competency graph) is designed to extend beyond fractions — see `02_technique/Architecture-Matiere-Pluggable.md`.
