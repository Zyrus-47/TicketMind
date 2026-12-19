# TicketMind — AI-Powered Multi-Agent Travel Agency Ticket Management System

> **Live Public Demo:** [https://tbo-opal.vercel.app/](https://tbo-opal.vercel.app/) *(Static Public Demo Mode works 100% client-side with zero backend, database, or API key required.)*

---

## 1. Project Overview

**TicketMind** is a full-stack B2B travel agency support operations platform that combines **five specialized AI & deterministic agents**, **LangGraph multi-agent orchestration**, **Server-Sent Events (SSE) live streaming**, and **human-in-the-loop approval checkpoints** to triage, investigate, route, and monitor complex travel support tickets.

TicketMind supports two cleanly isolated runtime modes:
- **Public Demo Mode** *(default for static hosting)* — Runs 100% in the browser using static, precomputed outputs for all five agents and simulated local approval/rejection flows with **zero FastAPI, PostgreSQL, or Gemini API calls**.
- **Live AI Mode** *(local full-stack installation)* — Connects the React frontend to FastAPI, PostgreSQL, Alembic migrations, LangGraph checkpointing, and the Google Gemini API using your own local `GEMINI_API_KEY`.

---

## 2. Problem Statement

B2B travel agency operations desks handle high-stakes, time-sensitive issues every day—delayed refunds after supplier credit notes, missing hotel confirmation vouchers before check-in, duplicate payment settlements, cross-region escalations, and Last Cancellation Date (LCD) penalty cutoffs.

Traditional ticketing tools force agents to manually:
- Search scattered booking, payment, cancellation, and historical ticket records.
- Re-read long email threads without leaking internal notes to external agencies or suppliers.
- Calculate regional workload fit and travel-deadline risk under tight check-in/LCD buffers.
- Transfer tickets across regional queues while accidentally dropping active supplier recipients.

TicketMind solves this by pairing **read-only, database-grounded Gemini investigation** with **deterministic Python routing and SLA mathematics**, while requiring **explicit human approval** before any ticket ownership transfer, escalation, or external communication occurs.

---

## 3. Key Features

- **5 Specialized Agents** — Context Keeper, Intent Classification, Investigation Agent, Routing Agent, and SLA Sentinel.
- **Anti-Hallucination Evidence Grounding** — Investigation outputs separate verified PostgreSQL facts from AI-generated root-cause hypotheses and reject unverified record IDs.
- **LangGraph Orchestration with Parallel Execution** — Runs Context → Intent → Investigation, then fans out Routing ∥ SLA Sentinel in parallel before consolidating.
- **Real-Time SSE Streaming & Recovery** — Genuine LangGraph step-by-step streaming (`POST /api/workflows/tickets/{ticket_id}/stream`) with checkpoint recovery (`GET /api/workflows/{thread_id}`) on disconnect or browser refresh.
- **Human-in-the-Loop Checkpoints** — PostgreSQL-backed `SQLAlchemyCheckpointSaver` pauses at LangGraph `interrupt()` before mutations; operators explicitly Approve or Reject via `/resume`.
- **Locked Supplier Side-Thread Preservation** — Ownership transfers automatically preserve locked supplier email recipients across regional queues and record audit entries in `timeline_events`.
- **Alembic Schema Migrations & Idempotent Seeding** — Full 17-table schema managed by Alembic with safe, repeatable seeding.
- **Dual-Mode Frontend** — Pure-neutral dark split-workspace React UI supporting zero-backend Public Demo Mode and full-stack Live AI Mode.

---

## 4. Architecture Overview

```mermaid
flowchart LR
    subgraph Frontend["React + TypeScript + Vite Frontend"]
        Mode["ModeToggle\n(Demo vs Live AI)"]
        Demo["Public Demo Mode\n(Static 5-Agent Data\nSimulated Local Approvals\n0 Backend Calls)"]
        LiveUI["Live AI Mode\n(LiveTicketPicker +\nLiveWorkspace +\n5 Agent Panels)"]
        SSEClient["SSE Stream Client\n+ Checkpoint Recovery"]
    end

    subgraph Backend["FastAPI Backend (Local Live AI Mode)"]
        API["REST & SSE Routers\n/api/tickets, /api/agents,\n/api/workflows"]
        subgraph Graph["LangGraph Multi-Agent Orchestrator"]
            N1["1. Load Ticket"]
            N2["2. Context Keeper\n(Gemini + DB)"]
            N3["3. Intent Classifier\n(Gemini + Entities)"]
            N4["4. Investigation Agent\n(Gemini + 8 Read-Only Tools)"]
            N5["5a. Routing Agent\n(Deterministic 40/25/20/15)"]
            N6["5b. SLA Sentinel\n(Deterministic UTC Clocks)"]
            N7["6. Consolidate"]
            Gate["7. Human Approval Gate\n(LangGraph interrupt)"]
            Apply["8. Apply / Reject\n(Explicit Audit Mutation)"]
        end
        LLM["Shared Gemini Client\n(langchain-google-genai)"]
    end

    subgraph Storage["PostgreSQL (Managed by Alembic)"]
        OpsDB["13 Travel Ops Tables\n(tickets, bookings, payments,\ncancellations, suppliers,\nside_threads, timeline_events...)"]
        AgentDB["agent_results +\nworkflow_executions +\nlg_checkpoints"]
    end

    Mode --> Demo
    Mode --> LiveUI
    LiveUI <--> SSEClient
    SSEClient <-->|"HTTP / SSE"| API
    API --> N1
    N1 --> N2 --> N3 --> N4
    N4 --> N5
    N4 --> N6
    N5 --> N7
    N6 --> N7
    N7 --> Gate
    Gate -->|"Operator Approve / Reject"| Apply
    N2 & N3 & N4 --> LLM
    N1 & N2 & N4 & N5 & N6 & Apply <--> OpsDB
    Graph <--> AgentDB
```

---

## 5. Five-Agent Explanation

| # | Agent | Execution Engine | Responsibility |
|---|-------|------------------|----------------|
| 1 | **Context Keeper** | Gemini + SQLAlchemy tools | Retrieves customer profile, agency tier, booking summary, chronologically sorted historical tickets (excluding current ticket), and visibility-safe prior messages. |
| 2 | **Intent Classifier** | Gemini + DB entity verification | Classifies ticket into 8 travel categories (`Booking Confirmation`, `Cancellation`, `Refund`, `Duplicate Payment`, `Hotel Reservation`, `Booking Modification`, `Supplier Issue`, `General Travel Support`), extracts verified entities, assigns priority & confidence score (`0..1`), and supports manual operator overrides. |
| 3 | **Investigation Agent** | Gemini + 8 read-only `StructuredTool`s | Investigates only intent-relevant PostgreSQL tables (bookings, payments, duplicate charges, refunds, cancellations, credit notes, supplier threads), validates all cited `evidence_ids` against real DB results, and separates **Verified DB Evidence** from **AI Root-Cause Hypothesis**. |
| 4 | **Routing Agent** | Deterministic Python | Filters eligible, in-shift, within-capacity agents and ranks them using configurable 40/25/20/15 weighted scoring with deterministic tie-breaking and fallback queues. |
| 5 | **SLA Sentinel** | Deterministic Python (UTC) | Evaluates priority base SLA vs. check-in & LCD travel buffers, classifies `on_track` / `at_risk` / `breached`, logs idempotent `sla_transition` timeline events, and recommends tiered escalations. |

---

## 6. Technology Stack

- **Frontend:** React 18, TypeScript 5, Vite 5, Tailwind CSS 3, Lucide Icons, Zustand, Vitest + React Testing Library.
- **Backend:** Python 3.11+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0, Alembic, `psycopg2-binary`, APScheduler (optional lightweight SLA monitor).
- **AI & Orchestration:** LangChain (`langchain`, `langchain-core`), `langchain-google-genai` (Google Gemini), LangGraph (`langgraph`) with custom PostgreSQL-compatible `SQLAlchemyCheckpointSaver`.
- **Database:** PostgreSQL 15+ (with SQLite supported for isolated automated pytest suites).

---

## 7. LangGraph Workflow Explanation

1. **`load_ticket`** — Validates the ticket exists in PostgreSQL and loads base context.
2. **`context_keeper`** — Runs Agent 1 with bounded retries on transient Gemini errors.
3. **`intent_classifier`** — Runs Agent 2; flags `requires_human_review` if confidence `< 0.70` or booking identifier is unverified.
4. **`investigation`** — Conditional edge ensures required upstream context/intent succeeded before invoking Agent 3; otherwise gracefully skips and preserves partial results.
5. **`routing_agent` ∥ `sla_sentinel`** — Fan-out parallel execution of both deterministic agents (runs even if an LLM step failed, preserving partial completion).
6. **`consolidate`** — Merges verified database facts, AI summaries, routing & SLA outputs, errors, and required human approvals into `ApiConsolidatedWorkflowOutput`.
7. **`human_approval_gate`** — Calls LangGraph `interrupt()` whenever routing transfer, escalation, or external supplier communication is recommended, checkpointing state into `lg_checkpoints` / `lg_checkpoint_writes`.
8. **`apply_decision`** — On `POST /api/workflows/{thread_id}/resume`, invokes the existing explicit `/apply` services on approval or records a non-mutating rejection audit event on rejection.

---

## 8. Routing Algorithm

The Routing Agent computes a deterministic, explainable score in `[0.0, 1.0]` for every eligible support agent:

$$\text{Routing Score} = 0.40 \cdot S_{\text{region}} + 0.25 \cdot S_{\text{priority/skill}} + 0.20 \cdot S_{\text{availability}} + 0.15 \cdot S_{\text{rank}}$$

- **Hard Eligibility Exclusions:** Offline/unavailable agents, off-shift agents, agents at/above `max_load`, and agents lacking clearance for `Critical` / `High` tickets are excluded with explicit `excluded_agents` reasons.
- **Soft Region Penalty:** Cross-region candidates receive a lower `region_score` rather than hard exclusion so overflow queues remain functional.
- **Deterministic Tie-Breaking:** (1) Higher routing score → (2) Lower `current_load` → (3) Longest idle time (`last_assigned_at` oldest first) → (4) Stable `agent_id` alphabetical order.
- **Fallback Queue:** If zero agents are eligible, returns a regional fallback queue (`recommended_agent_id = null`) and sets `requires_human_review = true`.

---

## 9. SLA Calculation

All SLA timestamps are computed in **timezone-aware UTC**:

- **Configurable Base SLA Defaults:** `Critical = 1h`, `High = 4h`, `Medium = 12h`, `Low = 24h`.
- **Travel Deadline Buffers:** `check_in_date - 6h` (`SLA_CHECK_IN_BUFFER_HOURS`) and `last_cancellation_date - 4h` (`SLA_LCD_BUFFER_HOURS`), applied only when those booking dates exist in the database.
- **Deadline Formula:**
  - `base_deadline = ticket.created_at + base_sla_duration`
  - `travel_deadline = min(check_in - check_in_buffer, LCD - lcd_buffer)` *(when present)*
  - `final_deadline = min(base_deadline, travel_deadline)`
- **Status Rules:**
  - `breached` when `now >= final_deadline`
  - `at_risk` when `elapsed_percentage >= 70%` (`SLA_AT_RISK_THRESHOLD_PCT`)
  - `on_track` otherwise
- **Escalation Tiers:** Deterministic escalation rules inspect Critical priority, breached/at-risk SLA, imminent check-in/LCD, repeat customer contact, and verified investigation discrepancies to recommend `none`, `tier_1_lead`, `tier_2_em`, or `executive_bridge`.

---

## 10. Human Approval Mechanism

TicketMind **never** transfers ticket ownership, escalates tickets, or sends external supplier/customer messages automatically:

- When a workflow recommends an operational action, LangGraph pauses via `interrupt()` and returns `status: "awaiting_approval"` with structured `pending_approvals`.
- The operator reviews verified database evidence vs. AI hypotheses in the UI, optionally provides an `override_agent_id`, enters an audit reason, and clicks **Approve & resume** or **Reject**.
- Approving invokes the explicit apply services (`apply_routing_recommendation`, `apply_escalation_recommendation`), which:
  - Update `tickets.owner_id` / `tickets.status` and write a `routing_decisions` snapshot.
  - **Preserve all locked supplier recipients** (`is_locked = true`) on `side_threads` while adding the new owner email.
  - Record an immutable audit entry in `timeline_events`.
- Rejecting leaves ticket ownership/status unchanged and logs a rejection audit entry.

---

## 11. Demo Mode vs. Live AI Mode

| Capability | Public Demo Mode (`VITE_DEFAULT_APP_MODE=demo`) | Live AI Mode (`VITE_DEFAULT_APP_MODE=live`) |
|------------|--------------------------------------------------|---------------------------------------------|
| Backend / PostgreSQL required | **No** (100% client-side static data) | **Yes** (local FastAPI + PostgreSQL) |
| Gemini API key required | **No** (zero LLM calls) | **Yes** (user-supplied in `backend/.env`) |
| Network requests to FastAPI | **0 requests** | Real REST + SSE calls to `VITE_API_BASE_URL` |
| 5-Agent Panels | Precomputed static outputs for 5 B2B travel cases | Live Gemini + deterministic LangGraph execution |
| Human Approval Flow | Interactive local simulation (resettable anytime) | Real LangGraph checkpoint resume + PostgreSQL writes |
| Intended Deployment | Public static website ([Vercel](https://tbo-opal.vercel.app/) / Render Static Sites) | Local developer / self-hosted environment |

---

## 12. Screenshots & Workspace Layout

TicketMind uses a pure-neutral dark split-pane workspace (`#0D0D0D` canvas, `#171717` cards, `#212121` elevated surfaces):
1. **Case Picker View** — Full-width 3-column ticket grid with status, priority, and region filters (`DemoTicketPicker` in Demo Mode; paginated `LiveTicketPicker` in Live AI Mode) and a top-right `Live AI | Demo` mode toggle.
2. **Split Investigation Workspace (32/68)** —
   - **Left Pane:** Ticket details, agency/customer cards, booking/payment/cancellation ledger, external vs. internal messages, locked supplier side threads (with lock icons), and chronological audit timeline.
   - **Right Pane:** Workflow execution banner, conditional Human Approval Gate (shown only when actions are pending), and all **5 collapsible Agent Panels** (Context Keeper, Intent Classifier, Investigation Agent with separate Verified DB Evidence & AI Hypothesis sections, Routing Agent with 40/25/20/15 factor breakdown, and SLA Sentinel).

### Case Picker (Live AI Operations)
![TicketMind Case Picker](docs/screenshots/case-picker.png)

### Split Investigation Workspace (Live Gemini Multi-Agent Execution & Approved Actions)
![TicketMind Live Multi-Agent Workspace](docs/screenshots/live-workspace.jpg)

---

## 13. Prerequisites

- **Node.js** 18+ (tested with Node 22.15) and **npm** 9+
- **Python** 3.11+ (tested with Python 3.13) and **pip**
- **PostgreSQL** 15+ *(required for Live AI Mode; not required for Public Demo Mode)*
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/) *(required for Live AI Mode only)*

---

## 14. PostgreSQL Setup

1. Install and start PostgreSQL locally (or via Docker):
   ```bash
   # Example using Docker:
   docker run --name ticketmind-pg -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=your_local_password -e POSTGRES_DB=ticketmind -p 5432:5432 -d postgres:16
   ```
2. Or create the database using `psql`:
   ```sql
   CREATE DATABASE ticketmind;
   ```
3. Verify connection details (`host=localhost`, `port=5432`, `dbname=ticketmind`).

---

## 15. Gemini API Key Configuration

1. Copy `backend/.env.example` to `backend/.env`:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Edit `backend/.env` and set your local values:
   ```env
   DATABASE_URL=postgresql+psycopg2://postgres:your_local_password@localhost:5432/ticketmind
   GEMINI_API_KEY=your_gemini_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. **Security Note:** Never commit `backend/.env` or place `GEMINI_API_KEY` in frontend `.env` files, Vite variables (`VITE_*`), or browser storage.

---

## 16. Backend Installation & Startup

```bash
cd backend

# Create and activate virtual environment
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

# Install Python dependencies
pip install -r requirements.txt

# Run Alembic migrations (initializes all 17 PostgreSQL tables)
alembic upgrade head

# Seed realistic travel agency data (idempotent)
python -m app.utils.seed

# Start FastAPI server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs`.

---

## 17. Frontend Installation & Startup

From the repository root:

```bash
# Install Node dependencies
npm install

# Copy frontend env template for local Live AI Mode
cp .env.example .env
# .env contains:
# VITE_API_BASE_URL=http://127.0.0.1:8000
# VITE_DEFAULT_APP_MODE=live

# Start Vite dev server (http://localhost:5173)
npm run dev
```

To preview a production static build locally (defaults to Public Demo Mode unless `VITE_DEFAULT_APP_MODE=live`):
```bash
npm run build
npm run preview
```

---

## 18. Database Migrations & Seed Commands

Schema evolution is managed by **Alembic** (`backend/alembic.ini`, `backend/alembic/versions/0001_initial_schema.py`) covering all **17 tables**:
- 13 core travel tables: `agencies`, `users`, `customers`, `suppliers`, `bookings`, `payments`, `cancellations`, `tickets`, `side_threads`, `side_thread_recipients`, `messages`, `timeline_events`, `routing_decisions`
- 4 AI & orchestration tables: `agent_results`, `workflow_executions`, `lg_checkpoints`, `lg_checkpoint_writes`

```bash
cd backend

# Standard initialization / upgrade to latest schema
alembic upgrade head

# Inspect current revision
alembic current

# Preview raw PostgreSQL DDL without modifying a database
alembic -x url=postgresql+psycopg2://postgres:placeholder@localhost:5432/ticketmind upgrade head --sql

# Idempotent seed (safe to run repeatedly; skips if data already exists)
python -m app.utils.seed
```

> **WARNING (Destructive Command):** `python -m app.utils.seed --reset` deletes **all rows across all 17 tables** before inserting fresh seed data. **Do not** use `--reset` for standard installation or production environments.

---

## 19. API Documentation

| Method | Endpoint | Purpose |
|--------|----------|---------|
| `GET` | `/health` | Service health & database dialect status (never exposes credentials) |
| `GET` | `/api/tickets` | Paginated ticket listing (`page`, `page_size`, `status`, `priority`, `region`, `include_historical`) |
| `GET` | `/api/tickets/{ticket_id}` | Full ticket context (booking, payments, cancellations, messages, side threads, timeline, routing decisions) |
| `GET` | `/api/bookings/{booking_id}` | Booking details with supplier, payments, cancellations, and linked tickets |
| `GET` | `/api/customers/{customer_id}` | Customer profile with agency, bookings, and ticket history |
| `POST` | `/api/agents/context/{ticket_id}` | Execute Agent 1 (Context Keeper) |
| `POST` | `/api/agents/classify/{ticket_id}` | Execute Agent 2 (Intent Classification) |
| `POST` | `/api/agents/investigate/{ticket_id}` | Execute Agent 3 (Investigation Agent; reuses stored Phase 2 outputs) |
| `POST` | `/api/agents/route/{ticket_id}` | Execute Agent 4 (Routing recommendation — non-mutating) |
| `POST` | `/api/agents/route/{ticket_id}/apply` | Explicitly approve & apply routing transfer (preserves locked supplier recipients) |
| `POST` | `/api/agents/sla/{ticket_id}` | Execute Agent 5 (SLA Sentinel — idempotent timeline transition logging) |
| `GET` | `/api/agents/sla/active` | Read active SLA risk summary (never triggers Gemini calls) |
| `POST` | `/api/agents/escalate/{ticket_id}/apply` | Explicitly approve & apply ticket escalation |
| `GET` | `/api/agents/results/{ticket_id}` | Retrieve latest stored outputs for all 5 agents (zero LLM calls) |
| `POST` | `/api/workflows/tickets/{ticket_id}/run` | Start synchronous LangGraph workflow (supports `idempotency_key`) |
| `POST` | `/api/workflows/tickets/{ticket_id}/stream` | Start LangGraph workflow and stream real-time SSE events (`X-Workflow-Thread-Id`) |
| `GET` | `/api/workflows/tickets/{ticket_id}/latest` | Retrieve latest persisted workflow execution for a ticket (browser refresh recovery) |
| `GET` | `/api/workflows/{thread_id}` | Retrieve workflow status, outputs, and pending approvals by `thread_id` |
| `POST` | `/api/workflows/{thread_id}/resume` | Resume an interrupted workflow with human `approve` or `reject` decision |

---

## 20. Testing Instructions

All automated tests mock Gemini calls so `pytest` and `vitest` never consume real Gemini API quota.

```bash
# 1. Backend tests (Phases 1–7, including Alembic migrations, 5 agents, LangGraph & SSE)
cd backend
python -m pytest -v

# 2. Frontend tests (Live AI SSE, checkpoint recovery, Demo Mode 5-agent & zero-fetch isolation)
cd ..
npm test

# 3. Frontend TypeScript + production static bundle verification
npm run build
```

---

## 21. Public Static Deployment (Vercel / Render Static Sites)

The live static demo is deployed at **[https://tbo-opal.vercel.app/](https://tbo-opal.vercel.app/)**. The repository also includes [`render.yaml`](render.yaml) and [`public/_redirects`](public/_redirects) for zero-backend static hosting:

- **Live Public Demo:** [https://tbo-opal.vercel.app/](https://tbo-opal.vercel.app/)
- **Build Command:** `npm ci && npm run build`
- **Publish Directory:** `dist`
- **Environment Variable:** `VITE_DEFAULT_APP_MODE=demo`
- **SPA Fallback Rewrite:** `/* -> /index.html`

No FastAPI service, PostgreSQL database, or Gemini API key is deployed publicly. Visitors explore Public Demo Mode immediately, and clicking **Live AI** displays clear local installation instructions.

---

## 22. Known Limitations

- **No Authentication / RBAC Layer Yet:** Approval endpoints (`/apply`, `/resume`) enforce explicit `approved=true` / `decision="approve"` payloads and audit logging, but do not yet verify JWT/OAuth operator identities. Live AI Mode is intended for local or authenticated private-network deployments until operator auth is added.
- **No Outbound Email/SMTP Dispatch:** External customer and supplier replies are drafted and logged in the database rather than automatically transmitted via an SMTP or mail provider.
- **Database Verification Scope:** Automated test suites and live Gemini (`gemini-3.5-flash-lite`) end-to-end runs were verified locally with Alembic-migrated SQLite, and PostgreSQL DDL was verified offline via `alembic upgrade head --sql`. Production deployments should point `DATABASE_URL` to PostgreSQL 15+ and run `alembic upgrade head`.
- **Single-Node In-Process SSE Streaming:** SSE streams run inside FastAPI's async worker process; multi-replica horizontal scaling would require an external pub/sub broker.
