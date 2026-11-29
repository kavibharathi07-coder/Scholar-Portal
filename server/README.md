# Scholar Portal API

## Local development

1. Install dependencies with `uv sync`.
2. Start PostgreSQL and Redis from the repository root with `docker compose up -d postgres redis`.
3. Copy `.env.example` to `.env` if a local environment file is not already present.
4. Start the API with `uv run uvicorn main:app --reload`.

The API is available at `http://localhost:8000`; OpenAPI documentation is at
`http://localhost:8000/api/docs`.

## Student daily work API

All student routes use the `/api/v1/student` prefix and require the authenticated
student cookie.

- `GET /dashboard` returns the current Monday-Friday workweek, from Monday
  through today (or through Friday on weekends), with each elapsed day's
  `open`, `submitted`, or `missed` status and the completed-day percentage.
- `GET /profile` and `PATCH /profile` continue to read and update the student
  profile.
- `POST /submissions` accepts `multipart/form-data` fields `title`,
  `description`, and `file` (PDF, up to 10 MB). A student may submit once on a
  weekday in the `Asia/Kolkata` timezone. The day locks after its submission;
  submission is unavailable on weekends. Repeated or closed-day submissions
  return `409 Conflict`. Docker persists uploaded proofs in the
  `student_uploads` volume.
- `GET /history?year=2026&month=11&week=48` returns weekly statistics for
  completed weeks that have at least one submission. `year` and `month` are
  required; `week` is an optional ISO week number. Weeks are assigned to the
  month containing their Monday. A week reports `assigned_days` (always 5),
  `completed_days`, and `missed_days`. An unavailable month/week returns
  `404` with an explanatory message. The current incomplete week belongs on
  the dashboard, not in history.
- `GET /submissions/{submission_id}/proof` downloads a daily submission's PDF.
  History contains no per-submission details or proof links.

Dashboard day entries contain `date`, `day_of_week`, `status`, and `submission`
(null unless submitted). The dashboard's `current_week.progress` contains
`completed_days`, `elapsed_days`, and `completion_percentage`. History returns
`year`, `month`, and a `weeks` array containing `week`, `week_start`, `week_end`,
`assigned_days`, `completed_days`, and `missed_days`.

The old task-based tables and student `GET /tasks`, `POST
/tasks/{task_id}/submissions`, and `GET /progress` routes have been removed.

## Full Docker stack

From the repository root:

```shell
docker compose up --build
```

The default PostgreSQL database is `scholar_db`. Set values in the root `.env`
file to override the compose defaults. Never commit `.env` files or production
credentials.

For password-reset email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_PASSWORD`, and optionally `SMTP_FROM` in the repository-root `.env` file.
For Gmail, use an app password. Compose passes these settings to the API
container; `server/.env` is not loaded by Compose.

## Frontend development

From `frontend/Sign_in`:

```shell
npm install
npm run dev
```

The frontend defaults to `http://localhost:8000/api/v1`. Override it by setting
`VITE_API_BASE_URL` before starting Vite.