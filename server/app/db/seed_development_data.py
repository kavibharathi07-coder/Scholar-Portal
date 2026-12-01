import argparse
import hashlib
import re
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Sequence
from zoneinfo import ZoneInfo

import bcrypt
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import Base, engine
from app.models.User import User
from app.models.mentor import Mentor
from app.models.student import Student
from app.models.student_mentor import StudentMentor, StudentMentorHistory
from app.models.student_submission import (
    StudentSubmission,
    StudentSubmissionAttempt,
)
from app.services.mentor_service import REVIEW_FEEDBACK_OPTIONS
from app.services.student_service import UPLOAD_DIRECTORY


START_DATE = date(2026, 9, 1)
APP_TIMEZONE = ZoneInfo("Asia/Kolkata")
DEFAULT_PROOF_FILE = (
    Path(__file__).resolve().parents[2]
    / "seed_assets"
    / "weekly-report.pdf"
)

STUDENT_EMAILS = (
    "jeevanantham.s.2025.cse@rajalakshmi.edu.in",
    "kavibharathi.r.2025.cse@rajalakshmi.edu.in",
    "kanigasri.g.2025.cse@rajalakshmi.edu.in",
    "kamesh.s.2025.cse@rajalakshmi.edu.in",
    "dineshkumar.a.2025.cse@rajalakshmi.edu.in",
    "kamalesh.m.2025.cse@rajalakshmi.edu.in",
    "kamalesh.b.2025.cse@rajalakshmi.edu.in",
    "kamlesh.a.2025.cse@rajalakshmi.edu.in",
    "kavitha.s.2025.cse@rajalakshmi.edu.in",
)

MENTOR_ACCOUNTS = (
    ("mentor1", "mentor1@rajalakshmi.edu.in", "Mentor1@123"),
    ("mentor2", "mentor2@rajalakshmi.edu.in", "Mentor2@123"),
)

WEEKLY_SUBMISSION_TARGETS = (5, 4, 3, 3, 4, 2, 2, 4, 1)
MENTOR_INDEX_BY_STUDENT = (0, 1, 1, 0, 1, 0, 0, 1, 0)
OUTCOME_THRESHOLDS = (
    (85, 10, 5),
    (75, 15, 10),
    (60, 25, 15),
    (35, 50, 15),
    (80, 10, 10),
    (45, 20, 35),
    (40, 20, 40),
    (70, 20, 10),
    (35, 25, 40),
)


def _validate_development_database(bind: Engine) -> None:
    if settings.ENVIRONMENT.strip().lower() not in {
        "development",
        "dev",
        "docker",
        "test",
    }:
        raise RuntimeError(
            "Refusing to seed: ENVIRONMENT must identify a development database."
        )

    host = bind.url.host
    local_hosts = {"localhost", "127.0.0.1", "::1", "postgres"}
    if (
        host
        and host.lower() not in local_hosts
        and not settings.SEED_ALLOW_REMOTE_DATABASE
    ):
        raise RuntimeError(
            "Refusing to seed a non-local database host. For a dedicated "
            "development/staging database, explicitly set "
            "SEED_ALLOW_REMOTE_DATABASE=true."
        )


def _validate_student_emails(emails: Sequence[str]) -> tuple[str, ...]:
    normalized = tuple(email.strip().lower() for email in emails)
    if len(normalized) != 9 or len(set(normalized)) != 9:
        raise ValueError("Exactly 9 distinct student email addresses are required.")

    pattern = re.compile(
        r"^[a-z0-9]+(?:\.[a-z0-9]+)*\.2025\.cse@rajalakshmi\.edu\.in$"
    )
    invalid = [email for email in normalized if not pattern.fullmatch(email)]
    if invalid:
        raise ValueError(
            "Student emails must use the name.initial.2025.cse@"
            "rajalakshmi.edu.in format."
        )
    return normalized


def _hash_password(password: str) -> str:
    return bcrypt.hashpw(
        password.encode("utf-8"),
        bcrypt.gensalt(),
    ).decode("utf-8")


def _get_or_create_user(
    db: Session,
    *,
    name: str,
    email: str,
    password: str,
    role: str,
) -> tuple[User, bool]:
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is not None:
        if user.role.strip().lower() != role:
            raise ValueError(
                f"{email} already belongs to a non-{role} account; "
                "no account data was changed."
            )
        return user, False

    user = User(
        name=name,
        email=email,
        password_hash=_hash_password(password),
        role=role,
    )
    db.add(user)
    db.flush()
    return user, True


def _display_name(email: str) -> str:
    name_parts = email.split("@", 1)[0].split(".")[:-2]
    return " ".join(part.capitalize() for part in name_parts)


def _local_to_utc_naive(day: date, hour: int) -> datetime:
    return datetime.combine(
        day,
        time(hour=hour),
        tzinfo=APP_TIMEZONE,
    ).astimezone(timezone.utc).replace(tzinfo=None)


def _planned_weekdays(
    student_index: int,
    week_index: int,
    days_in_week: list[date],
) -> list[date]:
    target = min(WEEKLY_SUBMISSION_TARGETS[student_index], len(days_in_week))
    rotation = (student_index + week_index) % len(days_in_week)
    return [
        days_in_week[(rotation + offset) % len(days_in_week)]
        for offset in range(target)
    ]


def _submission_status(
    student_index: int,
    week_index: int,
    submission_date: date,
    today: date,
) -> str:
    if submission_date == today:
        return "SUBMITTED"

    score = (
        week_index * 29
        + submission_date.weekday() * 17
        + student_index * 13
    ) % 100
    accepted_threshold, rejected_threshold, _ = OUTCOME_THRESHOLDS[
        student_index
    ]
    if score < accepted_threshold:
        return "APPROVED"
    if score < accepted_threshold + rejected_threshold:
        return "REVISION_REQUIRED"
    return "SUBMITTED"


def _proof_bytes_and_storage_name(proof_file: Path) -> tuple[bytes, str]:
    if not proof_file.is_file() or proof_file.suffix.lower() != ".pdf":
        raise ValueError(f"Proof file must be an existing PDF: {proof_file}")

    file_bytes = proof_file.read_bytes()
    if not file_bytes.startswith(b"%PDF-"):
        raise ValueError(f"Proof file does not have a PDF signature: {proof_file}")
    if len(file_bytes) > settings.MAX_UPLOAD_SIZE:
        raise ValueError(
            f"Proof file exceeds the configured {settings.MAX_UPLOAD_SIZE}-byte limit."
        )

    digest = hashlib.sha256(file_bytes).hexdigest()
    storage_name = f"seed-{digest[:54]}.pdf"
    return file_bytes, storage_name


def seed_development_database(
    bind: Engine,
    proof_file: Path = DEFAULT_PROOF_FILE,
    student_emails: Sequence[str] = STUDENT_EMAILS,
    today: date | None = None,
) -> dict[str, int]:
    _validate_development_database(bind)
    emails = _validate_student_emails(student_emails)
    proof_file = Path(proof_file)
    file_bytes, storage_name = _proof_bytes_and_storage_name(proof_file)
    today = today or datetime.now(APP_TIMEZONE).date()
    if today < START_DATE:
        raise ValueError("Current date is earlier than the configured seed start date.")

    Base.metadata.create_all(bind=bind)
    upload_directory = UPLOAD_DIRECTORY.resolve()
    upload_directory.mkdir(parents=True, exist_ok=True)
    proof_path = upload_directory / storage_name
    proof_was_created = not proof_path.exists()
    if proof_was_created:
        proof_path.write_bytes(file_bytes)
    elif hashlib.sha256(proof_path.read_bytes()).digest() != hashlib.sha256(
        file_bytes
    ).digest():
        raise ValueError(f"Existing proof storage file does not match: {proof_path}")

    summary = {
        "student_accounts_created": 0,
        "student_accounts_reused": 0,
        "mentor_accounts_created": 0,
        "mentor_accounts_reused": 0,
        "assignments_created": 0,
        "weekly_submissions_created": 0,
        "submission_attempts_created": 0,
        "existing_submissions_skipped": 0,
        "weekly_student_pairs_expected": 0,
        "proof_file_copied": int(proof_was_created),
    }

    try:
        with Session(bind) as db, db.begin():
            mentors: list[Mentor] = []
            for name, email, password in MENTOR_ACCOUNTS:
                user, created = _get_or_create_user(
                    db,
                    name=name,
                    email=email,
                    password=password,
                    role="mentor",
                )
                if db.scalar(
                    select(Student).where(Student.user_id == user.id)
                ) is not None:
                    raise ValueError(
                        f"{email} already has a student profile; "
                        "no existing account data was changed."
                    )
                summary[
                    "mentor_accounts_created" if created
                    else "mentor_accounts_reused"
                ] += 1
                mentor = db.scalar(
                    select(Mentor).where(Mentor.user_id == user.id)
                )
                if mentor is None:
                    mentor = Mentor(user_id=user.id, designation="Mentor")
                    db.add(mentor)
                    db.flush()
                mentors.append(mentor)

            students: list[Student] = []
            for email in emails:
                user, created = _get_or_create_user(
                    db,
                    name=_display_name(email),
                    email=email,
                    password=email.split("@", 1)[0],
                    role="student",
                )
                if db.scalar(
                    select(Mentor).where(Mentor.user_id == user.id)
                ) is not None:
                    raise ValueError(
                        f"{email} already has a mentor profile; "
                        "no existing account data was changed."
                    )
                summary[
                    "student_accounts_created" if created
                    else "student_accounts_reused"
                ] += 1

                student = db.scalar(
                    select(Student).where(Student.user_id == user.id)
                )
                if student is None:
                    student = Student(
                        user_id=user.id,
                        department="CSE",
                        year=2,
                    )
                    db.add(student)
                    db.flush()
                elif student.department != "CSE" or student.year != 2:
                    raise ValueError(
                        f"{email} already has a different department/year; "
                        "no existing profile data was changed."
                    )
                students.append(student)

            default_assigned_at = _local_to_utc_naive(START_DATE, 9)
            for student_index, student in enumerate(students):
                mentor = mentors[MENTOR_INDEX_BY_STUDENT[student_index]]
                assignment = db.get(StudentMentor, (student.id, mentor.id))
                other_assignment = db.scalar(
                    select(StudentMentor).where(
                        StudentMentor.student_id == student.id
                    )
                )
                if (
                    other_assignment is not None
                    and other_assignment.mentor_id != mentor.id
                ):
                    raise ValueError(
                        f"Student {student.user.email} is already assigned "
                        "to another mentor; no assignment was changed."
                    )
                if assignment is None:
                    assignment = StudentMentor(
                        student_id=student.id,
                        mentor_id=mentor.id,
                        assigned_at=default_assigned_at,
                    )
                    db.add(assignment)
                    db.flush()
                    summary["assignments_created"] += 1

                history = db.scalar(
                    select(StudentMentorHistory).where(
                        StudentMentorHistory.student_id == student.id,
                        StudentMentorHistory.mentor_id == mentor.id,
                        StudentMentorHistory.assigned_at == assignment.assigned_at,
                    )
                )
                if history is None:
                    db.add(
                        StudentMentorHistory(
                            student_id=student.id,
                            mentor_id=mentor.id,
                            mentor_email=mentor.user.email.lower(),
                            assigned_at=assignment.assigned_at,
                        )
                    )
                elif history.unassigned_at is not None:
                    raise ValueError(
                        f"Active assignment history is closed for "
                        f"{student.user.email}; no existing history was changed."
                    )

            db.flush()
            first_week = START_DATE - timedelta(days=START_DATE.weekday())
            week_start = first_week
            week_index = 0
            now = datetime.now(timezone.utc).replace(tzinfo=None)

            while week_start <= today:
                days_in_week = [
                    week_start + timedelta(days=offset)
                    for offset in range(5)
                    if START_DATE <= week_start + timedelta(days=offset) <= today
                ]
                for student_index, student in enumerate(students):
                    planned_days = _planned_weekdays(
                        student_index,
                        week_index,
                        days_in_week,
                    )
                    if planned_days:
                        summary["weekly_student_pairs_expected"] += 1

                    mentor = mentors[MENTOR_INDEX_BY_STUDENT[student_index]]
                    for submission_date in planned_days:
                        existing = db.scalar(
                            select(StudentSubmission).where(
                                StudentSubmission.student_id == student.id,
                                StudentSubmission.submission_date
                                == submission_date,
                            )
                        )
                        if existing is not None:
                            summary["existing_submissions_skipped"] += 1
                            continue

                        submission_status = _submission_status(
                            student_index,
                            week_index,
                            submission_date,
                            today,
                        )
                        submitted_at = _local_to_utc_naive(
                            submission_date,
                            12,
                        )
                        if submission_date == today:
                            submitted_at = min(submitted_at, now)

                        reviewed_at = None
                        reviewed_by = None
                        feedback = None
                        if submission_status != "SUBMITTED":
                            reviewed_at = _local_to_utc_naive(
                                submission_date,
                                16,
                            )
                            reviewed_by = mentor.id
                            if submission_status == "REVISION_REQUIRED":
                                feedback_index = (
                                    student_index + week_index
                                ) % len(REVIEW_FEEDBACK_OPTIONS)
                                feedback = REVIEW_FEEDBACK_OPTIONS[feedback_index]

                        submission = StudentSubmission(
                            student_id=student.id,
                            mentor_id=mentor.id,
                            submission_date=submission_date,
                            title=f"Weekly progress - {submission_date.isoformat()}",
                            description=(
                                "Development seed work record using the supplied "
                                "weekly report PDF."
                            ),
                            proof_filename=proof_file.name,
                            proof_storage_name=storage_name,
                            submitted_at=submitted_at,
                            attempt_number=1,
                            status=submission_status,
                            review_feedback=feedback,
                            reviewed_by=reviewed_by,
                            reviewed_at=reviewed_at,
                            resubmit_until=None,
                        )
                        db.add(submission)
                        db.flush()
                        db.add(
                            StudentSubmissionAttempt(
                                submission_id=submission.id,
                                attempt_number=1,
                                title=submission.title,
                                description=submission.description,
                                proof_filename=submission.proof_filename,
                                proof_storage_name=storage_name,
                                submitted_at=submitted_at,
                                status=submission_status,
                                review_feedback=feedback,
                                reviewed_by=reviewed_by,
                                reviewed_at=reviewed_at,
                                resubmit_until=None,
                            )
                        )
                        summary["weekly_submissions_created"] += 1
                        summary["submission_attempts_created"] += 1

                week_start += timedelta(days=7)
                week_index += 1
    except Exception:
        if proof_was_created and proof_path.exists():
            proof_path.unlink()
        raise

    return summary


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed the configured local development database."
    )
    parser.add_argument(
        "--proof-file",
        type=Path,
        default=DEFAULT_PROOF_FILE,
        help="Existing PDF file to copy into the application's upload directory.",
    )
    args = parser.parse_args()
    summary = seed_development_database(engine, proof_file=args.proof_file)
    for key, value in summary.items():
        print(f"{key}: {value}")


if __name__ == "__main__":
    main()
