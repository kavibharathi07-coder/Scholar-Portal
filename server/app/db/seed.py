from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import bcrypt
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.db.session import Base
from app.core.config import settings
from app.models.User import User
from app.models.mentor import Mentor
from app.models.student import Student
from app.models.student_mentor import StudentMentor, StudentMentorHistory
from app.models.student_submission import (
    StudentSubmission,
    StudentSubmissionAttempt,
)
from app.services.student_service import UPLOAD_DIRECTORY, _current_local_date


STUDENT_EMAIL = "student@rajalakshmi.edu.in"
STUDENT_PASSWORD = "Student@123"
MENTOR_EMAIL = "mentor@rajalakshmi.edu.in"
MENTOR_PASSWORD = "Mentor@123"
DEMO_PROOF_FILENAME = "demo-proof.pdf"
DEMO_PROOF_STORAGE_NAME = "demo-seed-proof.pdf"
APP_TIMEZONE = ZoneInfo("Asia/Kolkata")


def _build_demo_pdf() -> bytes:
    content = b"BT /F1 18 Tf 40 100 Td (Demo student proof) Tj ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>"
        ),
        (
            f"<< /Length {len(content)} >>\nstream\n".encode("ascii")
            + content
            + b"\nendstream"
        ),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]

    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for object_number, body in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{object_number} 0 obj\n".encode("ascii"))
        pdf.extend(body)
        pdf.extend(b"\nendobj\n")

    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    pdf.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    pdf.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(pdf)


def reset_and_seed_database(bind: Engine) -> None:
    """Replace all database rows with demo accounts and student activity."""
    Base.metadata.drop_all(bind=bind)
    Base.metadata.create_all(bind=bind)
    _seed_demo_data(bind)


def seed_database_if_empty(bind: Engine) -> None:
    """Create tables and seed demo records only for a new, empty database."""
    Base.metadata.create_all(bind=bind)
    with Session(bind=bind) as db:
        has_users = db.query(User.id).first() is not None
    if not has_users:
        _seed_demo_data(bind)
    else:
        _backfill_active_assignment_history(bind)


def _backfill_active_assignment_history(bind: Engine) -> None:
    with Session(bind=bind) as db, db.begin():
        assignments = (
            db.query(StudentMentor)
            .order_by(
                StudentMentor.student_id.asc(),
                StudentMentor.assigned_at.desc(),
                StudentMentor.mentor_id.desc(),
            )
            .all()
        )
        current_student_ids: set[int] = set()
        migration_time = datetime.now(timezone.utc).replace(tzinfo=None)
        for assignment in assignments:
            mentor = db.get(Mentor, assignment.mentor_id)
            if mentor is None or mentor.user is None:
                db.delete(assignment)
                continue
            history = (
                db.query(StudentMentorHistory)
                .filter(
                    StudentMentorHistory.student_id == assignment.student_id,
                    StudentMentorHistory.mentor_id == assignment.mentor_id,
                    StudentMentorHistory.assigned_at == assignment.assigned_at,
                )
                .first()
            )
            if history is None:
                history = StudentMentorHistory(
                    student_id=assignment.student_id,
                    mentor_id=assignment.mentor_id,
                    mentor_email=mentor.user.email.lower(),
                    assigned_at=assignment.assigned_at,
                )
                db.add(history)

            if assignment.student_id in current_student_ids:
                history.unassigned_at = history.unassigned_at or migration_time
                db.delete(assignment)
            else:
                current_student_ids.add(assignment.student_id)
                history.unassigned_at = None

    active_assignment_index = next(
        index
        for index in StudentMentor.__table__.indexes
        if index.name == "uq_student_mentor_one_active"
    )
    active_assignment_index.create(bind=bind, checkfirst=True)


def _seed_demo_data(bind: Engine) -> None:
    today = _current_local_date()
    first_of_month = today.replace(day=1)
    first_of_previous_month = (first_of_month - timedelta(days=1)).replace(day=1)
    first_date = first_of_previous_month
    last_date = today - timedelta(days=1)
    seeded_submissions: list[StudentSubmission] = []
    demo_resubmission_id: int | None = None

    with Session(bind=bind) as db, db.begin():
        student_user = User(
            name="Alex Student",
            email=STUDENT_EMAIL,
            password_hash=bcrypt.hashpw(
                STUDENT_PASSWORD.encode("utf-8"),
                bcrypt.gensalt(),
            ).decode("utf-8"),
            role="student",
        )
        mentor_user = User(
            name="Jordan Mentor",
            email=MENTOR_EMAIL,
            password_hash=bcrypt.hashpw(
                MENTOR_PASSWORD.encode("utf-8"),
                bcrypt.gensalt(),
            ).decode("utf-8"),
            role="mentor",
        )
        db.add_all([student_user, mentor_user])
        db.flush()

        student = Student(
            user_id=student_user.id,
            department="Computer Science",
            year=3,
        )
        mentor = Mentor(
            user_id=mentor_user.id,
            designation="Assistant Professor",
        )
        db.add_all([student, mentor])
        db.flush()

        db.add(
            StudentMentor(
                student_id=student.id,
                mentor_id=mentor.id,
                assigned_at=datetime.now(timezone.utc).replace(tzinfo=None),
            )
        )
        db.add(
            StudentMentorHistory(
                student_id=student.id,
                mentor_id=mentor.id,
                mentor_email=MENTOR_EMAIL,
                assigned_at=datetime.now(timezone.utc).replace(tzinfo=None),
            )
        )

        submission_date = first_date
        while submission_date <= last_date:
            if submission_date.weekday() < 5 and submission_date.weekday() != 2:
                submitted_at = datetime.combine(
                    submission_date,
                    time(hour=16),
                    tzinfo=APP_TIMEZONE,
                ).astimezone(timezone.utc).replace(tzinfo=None)
                submission = StudentSubmission(
                    student_id=student.id,
                    mentor_id=mentor.id,
                    submission_date=submission_date,
                    title=f"Daily progress {submission_date.isoformat()}",
                    description="Demo work log for frontend and API testing.",
                    proof_filename=DEMO_PROOF_FILENAME,
                    proof_storage_name=DEMO_PROOF_STORAGE_NAME,
                    submitted_at=submitted_at,
                    status="SUBMITTED",
                    attempt_number=1,
                )
                db.add(submission)
                seeded_submissions.append(submission)
            submission_date += timedelta(days=1)

        if settings.DEMO_RESUBMISSION_ENABLED:
            now = datetime.now(timezone.utc).replace(tzinfo=None)
            deadline = now + timedelta(hours=24)
            demo_submission = StudentSubmission(
                student_id=student.id,
                mentor_id=mentor.id,
                submission_date=today,
                title="Demo resubmission check",
                description="This sample is open for a frontend resubmission test.",
                proof_filename=DEMO_PROOF_FILENAME,
                proof_storage_name=DEMO_PROOF_STORAGE_NAME,
                submitted_at=now - timedelta(hours=1),
                attempt_number=1,
                status="REVISION_REQUIRED",
                review_feedback="Demo feedback: please upload the proof again.",
                reviewed_by=mentor.id,
                reviewed_at=now,
                resubmit_until=deadline,
            )
            db.add(demo_submission)
            db.flush()
            demo_resubmission_id = demo_submission.id
            db.add(
                StudentSubmissionAttempt(
                    submission_id=demo_submission.id,
                    attempt_number=1,
                    title=demo_submission.title,
                    description=demo_submission.description,
                    proof_filename=demo_submission.proof_filename,
                    proof_storage_name=demo_submission.proof_storage_name,
                    submitted_at=demo_submission.submitted_at,
                    status=demo_submission.status,
                    review_feedback=demo_submission.review_feedback,
                    reviewed_by=demo_submission.reviewed_by,
                    reviewed_at=demo_submission.reviewed_at,
                    resubmit_until=demo_submission.resubmit_until,
                )
            )

        db.flush()
        db.add_all(
            [
                StudentSubmissionAttempt(
                    submission_id=submission.id,
                    attempt_number=1,
                    title=submission.title,
                    description=submission.description,
                    proof_filename=submission.proof_filename,
                    proof_storage_name=submission.proof_storage_name,
                    submitted_at=submission.submitted_at,
                    status=submission.status,
                )
                for submission in seeded_submissions
            ]
        )
        proof_submission_id = seeded_submissions[0].id

    UPLOAD_DIRECTORY.mkdir(parents=True, exist_ok=True)
    (UPLOAD_DIRECTORY / DEMO_PROOF_STORAGE_NAME).write_bytes(_build_demo_pdf())

    print("Demo database seeded.")
    print(f"Student: {STUDENT_EMAIL} / {STUDENT_PASSWORD}")
    print(f"Mentor:  {MENTOR_EMAIL} / {MENTOR_PASSWORD}")
    print(
        "Demo proof: "
        f"/api/v1/student/submissions/{proof_submission_id}/proof"
    )
    if demo_resubmission_id is not None:
        print(
            "Demo resubmission: "
            f"/api/v1/student/submissions/{demo_resubmission_id}/resubmissions"
        )
    print("Seeded weekday activity from last month through yesterday.")
