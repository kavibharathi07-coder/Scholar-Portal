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
  `description`, and `file` (PDF, up to 10 MB). An optional
  `submission_date=YYYY-MM-DD` allows a past-date submission only when an
  active mentor-granted extension exists for that student and date. The current
  date remains open on weekdays; future dates and unextended past dates are
  rejected.
- `POST /submissions/{submission_id}/resubmissions` accepts the same multipart
  fields and creates a new attempt for the original submission date only while
  the submission is in `REVISION_REQUIRED` state and its `resubmit_until`
  deadline has not expired. Attempts retain their own proof and review
  information; the regular proof URL serves the latest attempt, while
  `?attempt_number=N` downloads a specific attempt.
- The dashboard exposes per-day `can_submit`, `can_resubmit`, `deadline`,
  review feedback, attempt number, and the statuses `resubmission_open`,
  `revision_required`, and `revision_overdue`. Days awaiting revision do not
  count as completed. Docker persists uploaded proofs in the `student_uploads`
  volume.

The mentor API is not yet active. Its future review/extension actions must set
`StudentSubmission.status`, `review_feedback`, and `resubmit_until` for a
revision request, or create/update a `StudentDayExtension` for an unsubmitted
day. Student APIs will only honor those persisted mentor grants; they do not
provide a student-accessible way to grant or extend a deadline. Store deadline
timestamps as naive UTC in these `DateTime` columns; API responses expose them
as UTC timestamps.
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

## Startup demo database

Every API startup drops and recreates the database tables, then seeds a student,
a mentor, their assignment, weekday submissions from the previous month through
yesterday, and a downloadable dummy PDF proof. This intentionally deletes all
existing database data; only use this startup flow with a disposable test
database, never a database containing data you need to keep.

Demo logins:

| Role | Email | Password |
| --- | --- | --- |
| Student | `student@rajalakshmi.edu.in` | `Student@123` |
| Mentor | `mentor@rajalakshmi.edu.in` | `Mentor@123` |

The API prints the demo proof's relative URL on startup. It is also available
through the normal `/api/v1/student/submissions/{submission_id}/proof`
endpoint. The current date is left unseeded so a weekday submission can be
tested manually.

To temporarily seed today's demo submission as `REVISION_REQUIRED` with a
24-hour resubmission window, set the environment flag before starting Compose:

```powershell
$env:DEMO_RESUBMISSION_ENABLED = "true"
docker compose up --build
```

The startup output prints the demo resubmission URL. This mode replaces the
normal open-today sample with a synthetic mentor review so the student frontend
can exercise its resubmit flow. Set the flag to `"false"` and restart to return
to the normal seed.

## Full Docker stack

From the repository root:

```shell
docker compose up --build
```

The default PostgreSQL database is `scholar_db`. Set values in the root `.env`
file to override the compose defaults. Never commit `.env` files or production
credentials.

## Render development seeding

The Docker image includes the supplied proof at
`server/seed_assets/weekly-report.pdf`. Render's `DATABASE_URL` is accepted and
normalized for the installed psycopg 3 driver. The Docker start command listens
on Render's `PORT`.

Only enable the development dataset on a dedicated, non-production Render
service with its own development database. Set `ENVIRONMENT=development`,
`SEED_DEVELOPMENT_DATA=true`, and `SEED_ALLOW_REMOTE_DATABASE=true` in that
service's environment. Seeding is idempotent and runs when the service starts;
leave it enabled if the service uses an ephemeral filesystem so the proof file
is copied into the upload directory after each restart. For persistence of
student uploads, mount a Render disk at `/app/uploads`.

Do not enable these seed flags on a production service or production database.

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