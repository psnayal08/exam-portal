# 🎓 Online Examination Portal

A full-stack online examination platform with exam authoring, timed exam-taking,
automatic grading, and **webcam/microphone proctoring** (periodic snapshots +
event-triggered captures for tab-switches, missing/multiple faces, fullscreen exits,
and silence).

## Stack

| Layer    | Tech                                                        |
| -------- | ----------------------------------------------------------- |
| Backend  | Django 4.2 LTS · Django REST Framework · SimpleJWT          |
| Database | PostgreSQL 16 (via Docker Compose)                          |
| Frontend | React + Vite + TypeScript · Tailwind CSS · React Query · Zustand |
| Proctor  | `face-api.js` (in-browser face detection) · MediaDevices API |

## Roles

- **Admin** – full access; manage users via the Django admin at `/admin/`.
- **Teacher** – author exams/questions, view results, review proctoring reports.
- **Student** – take published exams (proctored, timed) and view results.

## Prerequisites

- Python 3.9+ and `pip`
- Node.js 20.18+ and `npm`
- Docker (for PostgreSQL) — or a local PostgreSQL and a matching `DATABASE_URL`

## Setup

```bash
# 1. Environment
cp .env.example .env          # adjust secrets if you like

# 2. Database (Postgres on host port 5433)
docker compose up -d

# 3. Backend
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
cd backend
../.venv/bin/python manage.py migrate
../.venv/bin/python manage.py seed          # demo users + sample exam
../.venv/bin/python manage.py seed_xpander  # "Xpander 2.0 | Week 1" AI Fluency exam (100-question pool)
../.venv/bin/python manage.py runserver     # http://127.0.0.1:8000
```

```bash
# 4. Frontend (in a second terminal)
cd frontend
npm install
npm run dev                                 # http://localhost:5173
```

The Vite dev server proxies `/api` and `/media` to Django, so just open
**http://localhost:5173**.

## Demo logins (created by `manage.py seed`)

| Role    | Email              | Password       |
| ------- | ------------------ | -------------- |
| Admin   | admin@exam.com     | admin12345     |
| Teacher | teacher@exam.com   | teacher12345   |
| Student | student@exam.com   | student12345   |

## Featured exam — Xpander 2.0 Week 1

`manage.py seed_xpander` creates **"Xpander 2.0 | Week 1 Assessment: AI Fluency
Foundations"** — a 100-question pool (single- and multiple-answer MCQs) covering
Anthropic's *AI Fluency Framework* (the 4Ds) and *AI Capabilities & Limitations*.

- **30 random questions** are drawn per attempt and **frozen** for that attempt.
- **30-minute** timer, **68% pass threshold**, up to **3 attempts**.
- The result page shows each option with **correct / your-pick** markers and an
  **explanation** per question (like the reference assessment), plus a Passed/Failed banner.

The question pool lives in [`backend/exams/question_bank.py`](backend/exams/question_bank.py).
Per-attempt random selection happens in `StartAttemptView`
([`backend/attempts/views.py`](backend/attempts/views.py)); the frozen subset is read back via
`GET /api/attempts/{id}/questions/`.

### Question pool / random subset (any exam)
Any exam can act as a pool: set **Questions per attempt** in the exam editor (0 = render all).
When set, each attempt renders a random sample of that size, scored out of the rendered marks.

## How it works

### Exam lifecycle
1. **Teacher** creates an exam, adds questions (single/multi MCQ, true/false,
   short answer), sets duration & max attempts, and publishes it.
2. **Student** sees published exams, consents to proctoring, and takes the exam in
   fullscreen. Answers autosave; the exam auto-submits when the timer expires.
3. On submit, objective questions are **auto-graded** (exact-set match for
   multi-select). Short-answer questions are flagged for **manual review**.
4. **Teacher** views per-exam results and a **proctoring report** per attempt
   (snapshot gallery, event timeline, integrity score).

### Proctoring
The browser captures the webcam/mic during an attempt (see
[`frontend/src/proctoring/useProctoring.ts`](frontend/src/proctoring/useProctoring.ts)):

- **Periodic snapshots** every 30s, plus **event-triggered** snapshots.
- **Face detection** via `face-api.js` → `no_face` / `multiple_faces`.
- **Focus/fullscreen** listeners → `tab_switch` / `blur` / `fullscreen_exit`.
- **Audio RMS** sampling → `no_audio`.

Each event carries a severity; the attempt's **integrity score** starts at 100 and
is reduced by weighted penalties (see `backend/attempts/services.py`).

Snapshots are stored on local disk under `backend/media/` (`MEDIA_ROOT`). For
production, swap in S3/object storage via `DEFAULT_FILE_STORAGE`.

### Face detection model files
The `face-api.js` tiny detector weights live in
[`frontend/public/models/`](frontend/public/models/). They are already included.
If missing, the proctoring hook **degrades gracefully** (tab-switch, fullscreen,
and audio checks still work). To re-fetch:

```bash
cd frontend/public/models
BASE="https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights"
curl -fsSLO "$BASE/tiny_face_detector_model-weights_manifest.json"
curl -fsSLO "$BASE/tiny_face_detector_model-shard1"
```

## API overview (all under `/api/`)

| Endpoint | Purpose |
| --- | --- |
| `POST auth/register/`, `auth/login/`, `auth/refresh/`, `GET auth/me/` | Auth (JWT) |
| `… exams/` (CRUD), `exams/{id}/questions/` | Teacher authoring |
| `GET exams/available/`, `exams/{id}/student-questions/` | Student exam access |
| `POST attempts/start/`, `attempts/{id}/answer/`, `attempts/{id}/submit/` | Attempt lifecycle |
| `GET attempts/{id}/result/`, `exams/{id}/results/` | Results |
| `POST proctoring/{attempt}/event/`, `proctoring/{attempt}/snapshot/` | Proctor capture |
| `GET proctoring/{attempt}/report/` | Teacher proctor report |

## Tests

```bash
cd backend
../.venv/bin/python manage.py test
```

Covers auto-grading (exact-set multi-select, short-answer manual review, integrity
penalties) and role-based permissions / attempt limits.

## Notes
- Proctoring requires **HTTPS or localhost** for camera/mic access (browser policy).
- Docker Postgres is published on host port **5433** to avoid clashing with a local
  PostgreSQL on 5432.
