from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.User import User
from app.models.mentor import Mentor
from app.models.student import Student
from app.models.student_mentor import StudentMentor
from app.models.student_submission import (
    StudentDayExtension,
    StudentSubmission,
    StudentSubmissionAttempt,
)


UPLOAD_DIRECTORY = Path("uploads/student_submissions")
APP_TIMEZONE = ZoneInfo("Asia/Kolkata")


def _current_local_date() -> date:
    return datetime.now(APP_TIMEZONE).date()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _api_datetime(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _find_student_record(db: Session, user: User) -> Student | None:
    return db.query(Student).filter(Student.user_id == user.id).first()


def _get_student_record(db: Session, user: User) -> Student:
    student_record = _find_student_record(db, user)

    if student_record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found.",
        )

    return student_record


def _get_current_mentor_assignment(
    db: Session,
    student_record: Student,
) -> StudentMentor | None:
    return (
        db.query(StudentMentor)
        .options(
            joinedload(StudentMentor.mentor).joinedload(Mentor.user)
        )
        .filter(StudentMentor.student_id == student_record.id)
        .order_by(
            StudentMentor.assigned_at.desc(),
            StudentMentor.mentor_id.desc(),
        )
        .first()
    )


def _get_mentor_name(student_record: Student) -> str:
    assignments = sorted(
        student_record.mentors,
        key=lambda assignment: (
            assignment.assigned_at,
            assignment.mentor_id,
        ),
        reverse=True,
    )
    for assignment in assignments:
        if assignment.mentor and assignment.mentor.user:
            return assignment.mentor.user.name

    return "Not assigned"


def _submission_data(submission: StudentSubmission) -> dict:
    mentor_name = (
        submission.mentor.user.name
        if submission.mentor and submission.mentor.user
        else None
    )
    return {
        "id": submission.id,
        "submission_date": submission.submission_date,
        "title": submission.title,
        "description": submission.description,
        "proof_filename": submission.proof_filename,
        "proof_url": f"/api/v1/student/submissions/{submission.id}/proof",
        "submitted_at": _api_datetime(submission.submitted_at),
        "mentor": mentor_name,
        "status": submission.status,
        "attempt_number": submission.attempt_number,
        "review_feedback": submission.review_feedback,
        "resubmit_until": _api_datetime(submission.resubmit_until),
    }


def get_student_dashboard_data(db: Session, student: User) -> dict:
    student_record = _get_student_record(db, student)
    today = _current_local_date()
    week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=4)
    as_of_date = min(today, week_end)

    submissions = (
        db.query(StudentSubmission)
        .options(
            joinedload(StudentSubmission.mentor).joinedload(Mentor.user)
        )
        .filter(
            StudentSubmission.student_id == student_record.id,
            StudentSubmission.submission_date >= week_start,
            StudentSubmission.submission_date <= as_of_date,
        )
        .order_by(StudentSubmission.submission_date.asc())
        .all()
    )
    submissions_by_date = {
        submission.submission_date: submission
        for submission in submissions
    }
    extensions = (
        db.query(StudentDayExtension)
        .filter(
            StudentDayExtension.student_id == student_record.id,
            StudentDayExtension.submission_date >= week_start,
            StudentDayExtension.submission_date <= as_of_date,
        )
        .all()
    )
    extensions_by_date = {
        extension.submission_date: extension
        for extension in extensions
    }

    days = []
    current_day = week_start
    now = _utc_now()
    while current_day <= as_of_date:
        submission = submissions_by_date.get(current_day)
        deadline = None
        review_feedback = None
        can_submit = False
        can_resubmit = False
        submission_status = (
            (submission.status or "SUBMITTED").upper()
            if submission
            else None
        )

        if submission_status == "APPROVED":
            day_status = "approved"
        elif submission_status == "REVISION_REQUIRED":
            deadline = _api_datetime(submission.resubmit_until)
            review_feedback = submission.review_feedback
            if submission.resubmit_until and now <= submission.resubmit_until:
                day_status = "resubmission_open"
                can_resubmit = True
            elif submission.resubmit_until:
                day_status = "revision_overdue"
            else:
                day_status = "revision_required"
        elif submission:
            day_status = "submitted"
        else:
            extension = extensions_by_date.get(current_day)
            if extension and now <= extension.deadline_at:
                deadline = _api_datetime(extension.deadline_at)
                day_status = "open"
                can_submit = True
            elif extension:
                deadline = _api_datetime(extension.deadline_at)
                day_status = "missed"
            elif current_day == today and today.weekday() < 5:
                day_status = "open"
                can_submit = True
            else:
                day_status = "missed"

        days.append({
            "date": current_day,
            "day_of_week": current_day.strftime("%A"),
            "status": day_status,
            "submission": _submission_data(submission) if submission else None,
            "deadline": deadline,
            "can_submit": can_submit,
            "can_resubmit": can_resubmit,
            "review_feedback": review_feedback,
        })
        current_day += timedelta(days=1)

    completed_days = sum(
        day["status"] in {"submitted", "approved"}
        for day in days
    )
    elapsed_days = len(days)

    return {
        "student": {
            "id": student_record.id,
            "name": student.name,
            "department": student_record.department,
            "mentor": _get_mentor_name(student_record),
        },
        "current_week": {
            "week_start": week_start,
            "week_end": week_end,
            "as_of_date": as_of_date,
            "progress": {
                "completed_days": completed_days,
                "elapsed_days": elapsed_days,
                "completion_percentage": round(
                    (completed_days / elapsed_days) * 100
                    if elapsed_days
                    else 0.0,
                    2,
                ),
            },
            "days": days,
        },
    }


def fetch_student_profile(db: Session, student: User) -> dict:
    student_record = _find_student_record(db, student)

    return {
        "id": student_record.id if student_record else student.id,
        "name": student.name,
        "email": student.email,
        "phone": getattr(student, "phone", None),
        "roll_no": getattr(student_record, "roll_no", None),
        "department": student_record.department if student_record else None,
        "year": student_record.year if student_record else None,
        "mentor": _get_mentor_name(student_record) if student_record else None,
    }


def update_student_profile(
    db: Session,
    student: User,
    updates: dict,
) -> dict:
    student_record = _get_student_record(db, student)

    unsupported_fields = {
        field
        for field in ("phone", "roll_no")
        if field in updates
    }

    if unsupported_fields:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Cannot update phone or roll_no because these fields "
                "do not exist in the current database models. "
                "Add the corresponding model columns and database migration first."
            ),
        )

    if "name" in updates:
        student.name = updates["name"]

    if "department" in updates:
        student_record.department = updates["department"]

    if "year" in updates:
        student_record.year = updates["year"]

    try:
        db.commit()
        db.refresh(student)
        db.refresh(student_record)
    except Exception:
        db.rollback()
        raise

    return fetch_student_profile(db, student)


def _validate_proof(file: UploadFile, file_bytes: bytes) -> str:
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    original_filename = (
        (file.filename or "")
        .replace("\\", "/")
        .rsplit("/", 1)[-1]
    )
    if not original_filename or Path(original_filename).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A PDF proof file is required.",
        )
    return original_filename


def create_student_submission(
    db: Session,
    student: User,
    title: str,
    description: str,
    file: UploadFile,
    file_bytes: bytes,
    submission_date: date | None = None,
) -> dict:
    student_record = _get_student_record(db, student)
    today = _current_local_date()
    target_date = submission_date or today
    now = _utc_now()

    if target_date > today:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A submission cannot be made for a future date.",
        )

    extension = (
        db.query(StudentDayExtension)
        .filter(
            StudentDayExtension.student_id == student_record.id,
            StudentDayExtension.submission_date == target_date,
        )
        .first()
    )
    if target_date < today and (
        extension is None or now > extension.deadline_at
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This past submission date has no active mentor extension.",
        )
    if extension and now > extension.deadline_at:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The mentor-granted submission deadline has expired.",
        )
    if target_date.weekday() >= 5 and extension is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Daily submissions are open Monday through Friday only.",
        )

    existing_submission = (
        db.query(StudentSubmission)
        .filter(
            StudentSubmission.student_id == student_record.id,
            StudentSubmission.submission_date == target_date,
        )
        .first()
    )
    if existing_submission:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "A submission already exists for this date. "
                "Use the resubmission endpoint if the mentor requested revisions."
            ),
        )

    original_filename = _validate_proof(file, file_bytes)
    stored_filename = f"{uuid4().hex}.pdf"
    UPLOAD_DIRECTORY.mkdir(parents=True, exist_ok=True)
    file_path = UPLOAD_DIRECTORY / stored_filename
    assignment = _get_current_mentor_assignment(db, student_record)
    submission = StudentSubmission(
        student_id=student_record.id,
        mentor_id=assignment.mentor_id if assignment else None,
        submission_date=target_date,
        title=title.strip(),
        description=description.strip(),
        proof_filename=original_filename,
        proof_storage_name=stored_filename,
        status="SUBMITTED",
        attempt_number=1,
        submitted_at=now,
    )

    try:
        file_path.write_bytes(file_bytes)
        db.add(submission)
        db.flush()
        db.add(
            StudentSubmissionAttempt(
                submission_id=submission.id,
                attempt_number=1,
                title=submission.title,
                description=submission.description,
                proof_filename=original_filename,
                proof_storage_name=stored_filename,
                submitted_at=now,
                status="SUBMITTED",
            )
        )
        db.commit()
        db.refresh(submission)
    except IntegrityError as exc:
        db.rollback()
        if file_path.exists():
            file_path.unlink()
        duplicate = (
            db.query(StudentSubmission.id)
            .filter(
                StudentSubmission.student_id == student_record.id,
                StudentSubmission.submission_date == target_date,
            )
            .first()
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A submission already exists for this date.",
            ) from exc
        raise
    except Exception:
        db.rollback()
        if file_path.exists():
            file_path.unlink()
        raise

    submission = (
        db.query(StudentSubmission)
        .options(
            joinedload(StudentSubmission.mentor).joinedload(Mentor.user)
        )
        .filter(StudentSubmission.id == submission.id)
        .one()
    )
    return _submission_data(submission)


def create_student_resubmission(
    db: Session,
    student: User,
    submission_id: int,
    title: str,
    description: str,
    file: UploadFile,
    file_bytes: bytes,
) -> dict:
    student_record = _get_student_record(db, student)
    submission = (
        db.query(StudentSubmission)
        .filter(
            StudentSubmission.id == submission_id,
            StudentSubmission.student_id == student_record.id,
        )
        .first()
    )
    if submission is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found.",
        )

    now = _utc_now()
    if (
        submission.status != "REVISION_REQUIRED"
        or submission.resubmit_until is None
        or now > submission.resubmit_until
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="There is no active mentor-authorized resubmission window.",
        )

    original_filename = _validate_proof(file, file_bytes)
    stored_filename = f"{uuid4().hex}.pdf"
    UPLOAD_DIRECTORY.mkdir(parents=True, exist_ok=True)
    file_path = UPLOAD_DIRECTORY / stored_filename
    next_attempt_number = submission.attempt_number + 1

    try:
        file_path.write_bytes(file_bytes)
        previous_attempt = (
            db.query(StudentSubmissionAttempt)
            .filter(
                StudentSubmissionAttempt.submission_id == submission.id,
                StudentSubmissionAttempt.attempt_number
                == submission.attempt_number,
            )
            .first()
        )
        if previous_attempt:
            previous_attempt.status = submission.status
            previous_attempt.review_feedback = submission.review_feedback
            previous_attempt.reviewed_by = submission.reviewed_by
            previous_attempt.reviewed_at = submission.reviewed_at
            previous_attempt.resubmit_until = submission.resubmit_until

        db.add(
            StudentSubmissionAttempt(
                submission_id=submission.id,
                attempt_number=next_attempt_number,
                title=title.strip(),
                description=description.strip(),
                proof_filename=original_filename,
                proof_storage_name=stored_filename,
                submitted_at=now,
                status="SUBMITTED",
            )
        )
        submission.title = title.strip()
        submission.description = description.strip()
        submission.proof_filename = original_filename
        submission.proof_storage_name = stored_filename
        submission.submitted_at = now
        submission.attempt_number = next_attempt_number
        submission.status = "SUBMITTED"
        submission.review_feedback = None
        submission.reviewed_by = None
        submission.reviewed_at = None
        submission.resubmit_until = None
        db.commit()
        db.refresh(submission)
    except IntegrityError as exc:
        db.rollback()
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A resubmission attempt was already recorded.",
        ) from exc
    except Exception:
        db.rollback()
        if file_path.exists():
            file_path.unlink()
        raise

    submission = (
        db.query(StudentSubmission)
        .options(
            joinedload(StudentSubmission.mentor).joinedload(Mentor.user)
        )
        .filter(StudentSubmission.id == submission.id)
        .one()
    )
    return _submission_data(submission)


def fetch_student_history(
    db: Session,
    student: User,
    year: int,
    month: int,
    week: int | None = None,
) -> dict:
    student_record = _get_student_record(db, student)
    first_of_month = date(year, month, 1)
    last_of_month = date(year, month, monthrange(year, month)[1])
    first_monday = first_of_month + timedelta(
        days=(7 - first_of_month.weekday()) % 7
    )
    week_starts = []
    current_week_start = first_monday
    while current_week_start <= last_of_month:
        week_starts.append(current_week_start)
        current_week_start += timedelta(days=7)

    today = _current_local_date()
    current_monday = today - timedelta(days=today.weekday())
    last_completed_week_start = (
        current_monday
        if today.weekday() >= 5
        else current_monday - timedelta(days=7)
    )
    week_starts = [
        week_start
        for week_start in week_starts
        if week_start <= last_completed_week_start
        and (
            week is None
            or week_start.isocalendar().week == week
        )
    ]

    if not week_starts:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="History is not available for the requested period.",
        )

    submissions = (
        db.query(
            StudentSubmission.submission_date,
            StudentSubmission.status,
        )
        .filter(
            StudentSubmission.student_id == student_record.id,
            StudentSubmission.submission_date >= week_starts[0],
            StudentSubmission.submission_date
            <= week_starts[-1] + timedelta(days=4),
        )
        .all()
    )
    completed_dates_by_week: dict[date, set[date]] = {
        week_start: set()
        for week_start in week_starts
    }
    for submission_date, submission_status in submissions:
        if submission_date.weekday() >= 5:
            continue
        if (submission_status or "").upper() in {
            "REVISION_REQUIRED",
            "REVISION_OVERDUE",
        }:
            continue
        submission_week_start = submission_date - timedelta(
            days=submission_date.weekday()
        )
        if submission_week_start in completed_dates_by_week:
            completed_dates_by_week[submission_week_start].add(submission_date)

    available_weeks = [
        week_start
        for week_start in week_starts
        if completed_dates_by_week[week_start]
    ]
    if not available_weeks:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="History is not available for the requested period.",
        )

    weeks = []
    for week_start in reversed(available_weeks):
        completed_days = len(completed_dates_by_week[week_start])
        weeks.append({
            "week": week_start.isocalendar().week,
            "week_start": week_start,
            "week_end": week_start + timedelta(days=4),
            "assigned_days": 5,
            "completed_days": completed_days,
            "missed_days": 5 - completed_days,
        })

    return {
        "year": year,
        "month": month,
        "weeks": weeks,
    }


def get_student_submission_proof(
    db: Session,
    student: User,
    submission_id: int,
    attempt_number: int | None = None,
) -> tuple[Path, str]:
    student_record = _get_student_record(db, student)
    submission = (
        db.query(StudentSubmission)
        .filter(
            StudentSubmission.id == submission_id,
            StudentSubmission.student_id == student_record.id,
        )
        .first()
    )
    if submission is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found.",
        )

    if attempt_number is None:
        proof_filename = submission.proof_filename
        proof_storage_name = submission.proof_storage_name
    else:
        attempt = (
            db.query(StudentSubmissionAttempt)
            .filter(
                StudentSubmissionAttempt.submission_id == submission.id,
                StudentSubmissionAttempt.attempt_number == attempt_number,
            )
            .first()
        )
        if attempt is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Submission attempt not found.",
            )
        proof_filename = attempt.proof_filename
        proof_storage_name = attempt.proof_storage_name

    proof_path = (UPLOAD_DIRECTORY / proof_storage_name).resolve()
    upload_directory = UPLOAD_DIRECTORY.resolve()
    if upload_directory not in proof_path.parents or not proof_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission proof file not found.",
        )

    return proof_path, proof_filename
