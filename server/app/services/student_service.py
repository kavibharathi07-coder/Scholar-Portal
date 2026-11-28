
from datetime import date, datetime
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.models.User import User
from app.models.student import Student
from app.models.mentor import Mentor
from app.models.weekly_submission import WeeklySubmission
from app.models.work import Work
from app.models.evaluation import Evaluation
from app.schemas.student_tasks import TaskStatus


UPLOAD_DIRECTORY = Path("uploads/student_submissions")


def _find_student_record(db: Session, user: User) -> Student | None:
    return (
        db.query(Student)
        .filter(Student.user_id == user.id)
        .first()
    )


def _get_student_record(db: Session, user: User) -> Student:
    student_record = _find_student_record(db, user)

    if student_record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found.",
        )

    return student_record


def _get_mentor_name(student_record: Student) -> str:
    for assignment in student_record.mentors:
        if assignment.mentor and assignment.mentor.user:
            return assignment.mentor.user.name

    return "Not assigned"


def _get_task_status(weekly_submission: WeeklySubmission) -> TaskStatus:
    works = weekly_submission.works

    if any(work.evaluations for work in works):
        return TaskStatus.APPROVED

    if works:
        return TaskStatus.SUBMITTED

    return TaskStatus.ASSIGNED


def _get_week_dates(year: int, week_number: int) -> tuple[date, date]:
    try:
        monday = date.fromisocalendar(year, week_number, 1)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid submission year or week number.",
        ) from exc

    sunday = date.fromisocalendar(year, week_number, 7)
    return monday, sunday


def _get_weekly_submissions(
    db: Session,
    student_record: Student,
) -> list[WeeklySubmission]:
    return (
        db.query(WeeklySubmission)
        .options(
            joinedload(WeeklySubmission.works).joinedload(Work.evaluations)
        )
        .filter(WeeklySubmission.student_id == student_record.id)
        .order_by(
            WeeklySubmission.year.desc(),
            WeeklySubmission.week_number.desc(),
        )
        .all()
    )


def get_student_dashboard_data(
    db: Session,
    student: User,
) -> dict:
    student_record = _get_student_record(db, student)
    weekly_submissions = _get_weekly_submissions(db, student_record)

    assigned_tasks = len(weekly_submissions)
    completed_tasks = 0
    pending_tasks = 0
    pending_review = 0

    for weekly_submission in weekly_submissions:
        task_status = _get_task_status(weekly_submission)

        if task_status == TaskStatus.APPROVED:
            completed_tasks += 1
        elif task_status == TaskStatus.ASSIGNED:
            pending_tasks += 1
        elif task_status == TaskStatus.SUBMITTED:
            pending_review += 1

    recent_tasks = []

    for weekly_submission in weekly_submissions[:5]:
        assigned_date, due_date = _get_week_dates(
            weekly_submission.year,
            weekly_submission.week_number,
        )

        latest_work = max(
            weekly_submission.works,
            key=lambda work: work.submitted_at or datetime.min,
            default=None,
        )

        recent_tasks.append({
            "task_id": weekly_submission.id,
            "title": (
                latest_work.title
                if latest_work
                else f"Week {weekly_submission.week_number} submission"
            ),
            "description": (
                latest_work.description
                if latest_work and latest_work.description
                else f"Weekly submission for week {weekly_submission.week_number}."
            ),
            "assigned_by": _get_mentor_name(student_record),
            "assigned_date": assigned_date,
            "due_date": due_date,
            "status": _get_task_status(weekly_submission).value,
        })

    recent_activity = []

    for weekly_submission in weekly_submissions[:5]:
        for work in sorted(
            weekly_submission.works,
            key=lambda item: item.submitted_at or datetime.min,
            reverse=True,
        ):
            recent_activity.append({
                "activity": "Work submitted",
                "description": work.title,
                "date": work.submitted_at,
                "task_id": weekly_submission.id,
                "work_id": work.id,
            })

    recent_activity = recent_activity[:5]

    return {
        "student": {
            "id": student_record.id,
            "name": student.name,
            "department": student_record.department,
            "mentor": _get_mentor_name(student_record),
        },
        "stats": {
            "assigned_tasks": assigned_tasks,
            "completed_tasks": completed_tasks,
            "pending_tasks": pending_tasks,
            "pending_review": pending_review,
        },
        "recent_tasks": recent_tasks,
        "recent_activity": recent_activity,
    }


def fetch_student_profile(
    db: Session,
    student: User,
) -> dict:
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


def fetch_student_tasks(
    db: Session,
    student: User,
    task_status: TaskStatus | None = None,
    page: int = 1,
    limit: int = 10,
) -> list[dict]:
    student_record = _get_student_record(db, student)
    weekly_submissions = _get_weekly_submissions(db, student_record)

    tasks = []

    for weekly_submission in weekly_submissions:
        current_status = _get_task_status(weekly_submission)

        if task_status is not None and current_status != task_status:
            continue

        assigned_date, due_date = _get_week_dates(
            weekly_submission.year,
            weekly_submission.week_number,
        )

        latest_work = max(
            weekly_submission.works,
            key=lambda work: work.submitted_at or datetime.min,
            default=None,
        )

        tasks.append({
            "task_id": weekly_submission.id,
            "title": (
                latest_work.title
                if latest_work
                else f"Week {weekly_submission.week_number} submission"
            ),
            "description": (
                latest_work.description
                if latest_work and latest_work.description
                else f"Weekly submission for week {weekly_submission.week_number}."
            ),
            "assigned_by": _get_mentor_name(student_record),
            "assigned_date": assigned_date,
            "due_date": due_date,
            "status": current_status.value,
        })

    start = (page - 1) * limit
    end = start + limit

    return tasks[start:end]


def submit_student_task(
    db: Session,
    student: User,
    task_id: int,
    comment: str,
    file: UploadFile,
    file_bytes: bytes,
) -> dict:
    student_record = _get_student_record(db, student)

    weekly_submission = (
        db.query(WeeklySubmission)
        .options(joinedload(WeeklySubmission.works))
        .filter(
            WeeklySubmission.id == task_id,
            WeeklySubmission.student_id == student_record.id,
        )
        .first()
    )

    if weekly_submission is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Weekly submission not found for this student.",
        )

    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    original_filename = Path(file.filename or "").name

    if not original_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid filename is required.",
        )

    extension = Path(original_filename).suffix.lower()
    stored_filename = f"{uuid4().hex}{extension}"

    UPLOAD_DIRECTORY.mkdir(parents=True, exist_ok=True)
    file_path = UPLOAD_DIRECTORY / stored_filename

    next_work_number = max(
        (work.work_number for work in weekly_submission.works),
        default=0,
    ) + 1

    work = Work(
        submission_id=weekly_submission.id,
        work_number=next_work_number,
        title=original_filename[:200],
        description=comment.strip(),
        file_url=file_path.as_posix(),
        submitted_at=datetime.utcnow(),
    )

    try:
        file_path.write_bytes(file_bytes)

        db.add(work)
        weekly_submission.status = "Submitted"
        db.commit()
        db.refresh(work)

    except Exception:
        db.rollback()

        if file_path.exists():
            file_path.unlink()

        raise

    return {
        "submission_id": work.id,
        "task_id": weekly_submission.id,
        "status": "SUBMITTED",
    }


def fetch_student_progress(
    db: Session,
    student: User,
) -> dict:
    student_record = _get_student_record(db, student)
    weekly_submissions = _get_weekly_submissions(db, student_record)

    total_tasks = len(weekly_submissions)
    completed_tasks = 0
    pending_tasks = 0
    pending_review = 0

    progress_history = []

    for weekly_submission in reversed(weekly_submissions):
        current_status = _get_task_status(weekly_submission)

        if current_status == TaskStatus.APPROVED:
            completed_tasks += 1
        elif current_status == TaskStatus.ASSIGNED:
            pending_tasks += 1
        elif current_status == TaskStatus.SUBMITTED:
            pending_review += 1

        progress_history.append({
            "task_id": weekly_submission.id,
            "week_number": weekly_submission.week_number,
            "year": weekly_submission.year,
            "status": current_status.value,
            "submitted_at": weekly_submission.submitted_at,
        })

    completion_percentage = (
        (completed_tasks / total_tasks) * 100
        if total_tasks
        else 0.0
    )

    return {
        "total_tasks": total_tasks,
        "completed_tasks": completed_tasks,
        "pending_tasks": pending_tasks,
        "pending_review": pending_review,
        "completion_percentage": round(completion_percentage, 2),
        "progress_history": progress_history,
    }