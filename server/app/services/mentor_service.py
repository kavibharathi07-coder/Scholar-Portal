from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.User import User
from app.models.mentor import Mentor
from app.models.notification import Notification
from app.models.student import Student
from app.models.student_mentor import StudentMentor, StudentMentorHistory
from app.models.student_submission import (
    StudentSubmission,
    StudentSubmissionAttempt,
)
from app.schemas.mentor_review import ReviewDecision, ReviewSubmissionRequest
from app.services.student_service import (
    UPLOAD_DIRECTORY,
    _api_datetime,
    _current_local_date,
    _submission_data,
    _utc_now,
    fetch_student_profile,
    get_student_dashboard_data,
)


REVIEW_FEEDBACK_OPTIONS = [
    "Please add more detail about the work you completed.",
    "Please clarify the steps you took and the result.",
    "Please correct the errors and upload the updated proof.",
    "The proof is unclear; please upload a readable version.",
    "Please include the required supporting evidence.",
    "Please address the assignment requirements before resubmitting.",
]


def _get_mentor_record(db: Session, user: User) -> Mentor:
    mentor = db.query(Mentor).filter(Mentor.user_id == user.id).first()
    if mentor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mentor profile not found.",
        )
    return mentor


def _get_assigned_students(db: Session, mentor: Mentor) -> list[Student]:
    return (
        db.query(Student)
        .join(StudentMentor, StudentMentor.student_id == Student.id)
        .options(joinedload(Student.user))
        .filter(StudentMentor.mentor_id == mentor.id)
        .order_by(Student.user_id.asc())
        .all()
    )


def _get_assigned_student(
    db: Session,
    mentor: Mentor,
    student_id: int,
) -> Student:
    student = (
        db.query(Student)
        .join(StudentMentor, StudentMentor.student_id == Student.id)
        .options(joinedload(Student.user))
        .filter(
            Student.id == student_id,
            StudentMentor.mentor_id == mentor.id,
        )
        .first()
    )
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned student not found.",
        )
    return student


def _student_item(student: Student, assigned_at: datetime) -> dict:
    return {
        "student_id": student.id,
        "name": student.user.name,
        "email": student.user.email,
        "department": student.department,
        "year": student.year,
        "assigned_at": _api_datetime(assigned_at),
    }


def _submission_item(submission: StudentSubmission) -> dict:
    item = _submission_data(submission)
    item["proof_url"] = (
        f"/api/v1/mentor/submissions/{submission.id}/proof"
    )
    item["submission_id"] = item.pop("id")
    return item


def list_mentor_students(
    db: Session,
    mentor_user: User,
    search: str | None,
    page: int,
    limit: int,
) -> list[dict]:
    mentor = _get_mentor_record(db, mentor_user)
    query = (
        db.query(Student, StudentMentor.assigned_at)
        .join(StudentMentor, StudentMentor.student_id == Student.id)
        .join(User, User.id == Student.user_id)
        .filter(StudentMentor.mentor_id == mentor.id)
    )
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            func.lower(User.name).like(func.lower(term))
            | func.lower(User.email).like(func.lower(term))
        )
    rows = (
        query.order_by(func.lower(User.name), Student.id)
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return [_student_item(student, assigned_at) for student, assigned_at in rows]


def assign_student(
    db: Session,
    mentor_user: User,
    email: str,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    normalized_email = email.strip().lower()
    if not normalized_email.endswith("@rajalakshmi.edu.in"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please use the student's official @rajalakshmi.edu.in email.",
        )

    student_user = (
        db.query(User)
        .filter(func.lower(User.email) == normalized_email)
        .first()
    )
    if student_user is None or student_user.role.strip().lower() != "student":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student account not found.",
        )

    student = (
        db.query(Student)
        .filter(Student.user_id == student_user.id)
        .with_for_update()
        .first()
    )
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found.",
        )

    existing_assignment = (
        db.query(StudentMentor)
        .filter(StudentMentor.student_id == student.id)
        .first()
    )
    if existing_assignment is not None:
        message = (
            "Student is already assigned to you."
            if existing_assignment.mentor_id == mentor.id
            else "Student is already assigned to another mentor."
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=message,
        )

    assigned_at = _utc_now()
    assignment = StudentMentor(
        student_id=student.id,
        mentor_id=mentor.id,
        assigned_at=assigned_at,
    )
    history = StudentMentorHistory(
        student_id=student.id,
        mentor_id=mentor.id,
        mentor_email=mentor_user.email.lower(),
        assigned_at=assigned_at,
    )
    try:
        db.add_all([assignment, history])
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student is already assigned to a mentor.",
        ) from exc

    return {
        "student_id": student.id,
        "student_email": student_user.email,
        "mentor_id": mentor.id,
        "mentor_email": mentor_user.email,
        "assigned_at": _api_datetime(assigned_at),
    }


def remove_student(
    db: Session,
    mentor_user: User,
    student_id: int,
) -> None:
    mentor = _get_mentor_record(db, mentor_user)
    assignment = (
        db.query(StudentMentor)
        .filter(
            StudentMentor.student_id == student_id,
            StudentMentor.mentor_id == mentor.id,
        )
        .with_for_update()
        .first()
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned student not found.",
        )
    now = _utc_now()
    history = (
        db.query(StudentMentorHistory)
        .filter(
            StudentMentorHistory.student_id == student_id,
            StudentMentorHistory.mentor_id == mentor.id,
            StudentMentorHistory.unassigned_at.is_(None),
        )
        .order_by(StudentMentorHistory.assigned_at.desc())
        .first()
    )
    if history:
        history.unassigned_at = now
    db.delete(assignment)
    db.commit()


def reassign_student(
    db: Session,
    current_mentor_user: User,
    student_id: int,
    new_mentor_email: str,
) -> dict:
    current_mentor = _get_mentor_record(db, current_mentor_user)
    student = _get_assigned_student(db, current_mentor, student_id)
    normalized_email = new_mentor_email.strip().lower()
    if not normalized_email.endswith("@rajalakshmi.edu.in"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please use the new mentor's official college email.",
        )

    new_mentor_user = (
        db.query(User)
        .filter(
            func.lower(User.email) == normalized_email,
            func.lower(User.role) == "mentor",
        )
        .first()
    )
    if new_mentor_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mentor account not found.",
        )
    new_mentor = _get_mentor_record(db, new_mentor_user)
    if new_mentor.id == current_mentor.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Student is already assigned to this mentor.",
        )

    assignment = (
        db.query(StudentMentor)
        .filter(
            StudentMentor.student_id == student.id,
            StudentMentor.mentor_id == current_mentor.id,
        )
        .with_for_update()
        .first()
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned student not found.",
        )

    now = _utc_now()
    old_history = (
        db.query(StudentMentorHistory)
        .filter(
            StudentMentorHistory.student_id == student.id,
            StudentMentorHistory.mentor_id == current_mentor.id,
            StudentMentorHistory.unassigned_at.is_(None),
        )
        .order_by(StudentMentorHistory.assigned_at.desc())
        .first()
    )
    if old_history:
        old_history.unassigned_at = now

    db.delete(assignment)
    db.flush()
    db.add(
        StudentMentor(
            student_id=student.id,
            mentor_id=new_mentor.id,
            assigned_at=now,
        )
    )
    db.add(
        StudentMentorHistory(
            student_id=student.id,
            mentor_id=new_mentor.id,
            mentor_email=new_mentor_user.email.lower(),
            assigned_at=now,
        )
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student assignment changed before reassignment completed.",
        ) from exc

    return {
        "student_id": student.id,
        "student_email": student.user.email,
        "mentor_id": new_mentor.id,
        "mentor_email": new_mentor_user.email,
        "assigned_at": _api_datetime(now),
    }


def fetch_assignment_history(
    db: Session,
    mentor_user: User,
    student_id: int,
) -> list[dict]:
    mentor = _get_mentor_record(db, mentor_user)
    _get_assigned_student(db, mentor, student_id)
    rows = (
        db.query(StudentMentorHistory)
        .filter(StudentMentorHistory.student_id == student_id)
        .order_by(StudentMentorHistory.assigned_at.desc())
        .all()
    )
    return [
        {
            "mentor_email": row.mentor_email,
            "assigned_at": _api_datetime(row.assigned_at),
            "unassigned_at": _api_datetime(row.unassigned_at),
        }
        for row in rows
    ]


def get_mentor_dashboard(
    db: Session,
    mentor_user: User,
    week_start: date | None = None,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    today = _current_local_date()
    current_week_start = today - timedelta(days=today.weekday())
    selected_week_start = week_start or current_week_start
    if selected_week_start.weekday() != 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="week_start must be a Monday.",
        )
    if selected_week_start > current_week_start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A future week is not available.",
        )

    week_end = selected_week_start + timedelta(days=4)
    as_of_date = min(today, week_end)
    students = _get_assigned_students(db, mentor)
    student_ids = [student.id for student in students]

    submissions_by_date: dict[date, set[int]] = {}
    if student_ids and selected_week_start <= as_of_date:
        submissions = (
            db.query(StudentSubmission.submission_date, StudentSubmission.student_id)
            .filter(
                StudentSubmission.student_id.in_(student_ids),
                StudentSubmission.submission_date >= selected_week_start,
                StudentSubmission.submission_date <= as_of_date,
            )
            .all()
        )
        for submission_date, student_id in submissions:
            submissions_by_date.setdefault(submission_date, set()).add(student_id)

    days = []
    current_day = selected_week_start
    while current_day <= as_of_date:
        submitted_count = len(submissions_by_date.get(current_day, set()))
        total_students = len(students)
        days.append({
            "date": current_day,
            "day_of_week": current_day.strftime("%A"),
            "total_students": total_students,
            "submitted_count": submitted_count,
            "missing_count": total_students - submitted_count,
        })
        current_day += timedelta(days=1)

    return {
        "mentor": {
            "id": mentor.id,
            "name": mentor_user.name,
            "email": mentor_user.email,
        },
        "week_start": selected_week_start,
        "week_end": week_end,
        "as_of_date": as_of_date,
        "total_students": len(students),
        "days": days,
    }


def get_mentor_day_students(
    db: Session,
    mentor_user: User,
    selected_date: date,
    work_status: str,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    if selected_date.weekday() >= 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Daily student work is available for weekdays only.",
        )
    today = _current_local_date()
    if selected_date > today:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A future day's work is not available.",
        )

    students = _get_assigned_students(db, mentor)
    student_ids = [student.id for student in students]
    submissions = (
        db.query(StudentSubmission)
        .options(joinedload(StudentSubmission.mentor).joinedload(Mentor.user))
        .filter(
            StudentSubmission.student_id.in_(student_ids),
            StudentSubmission.submission_date == selected_date,
        )
        .all()
        if student_ids
        else []
    )
    by_student = {submission.student_id: submission for submission in submissions}

    if work_status == "submitted":
        selected_students = [
            student for student in students if student.id in by_student
        ]
    else:
        selected_students = [
            student for student in students if student.id not in by_student
        ]

    return {
        "date": selected_date,
        "status": work_status,
        "total_students": len(students),
        "submitted_count": len(by_student),
        "missing_count": len(students) - len(by_student),
        "data": [
            {
                "student_id": student.id,
                "name": student.user.name,
                "email": student.user.email,
                "department": student.department,
                "submission": (
                    _submission_item(by_student[student.id])
                    if student.id in by_student
                    else None
                ),
            }
            for student in selected_students
        ],
    }


def get_assigned_student_dashboard(
    db: Session,
    mentor_user: User,
    student_id: int,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    student = _get_assigned_student(db, mentor, student_id)
    dashboard = get_student_dashboard_data(db=db, student=student.user)
    for day in dashboard["current_week"]["days"]:
        submission = day.get("submission")
        if submission:
            submission["proof_url"] = (
                f"/api/v1/mentor/submissions/{submission['id']}/proof"
            )
    return dashboard


def get_assigned_student_profile(
    db: Session,
    mentor_user: User,
    student_id: int,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    student = _get_assigned_student(db, mentor, student_id)
    return fetch_student_profile(db=db, student=student.user)


def get_assigned_student_history(
    db: Session,
    mentor_user: User,
    student_id: int,
    year: int,
    week: int,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    student = _get_assigned_student(db, mentor, student_id)
    try:
        week_start = date.fromisocalendar(year, week, 1)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The requested ISO year and week are invalid.",
        ) from exc

    today = _current_local_date()
    if week_start > today:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="History is not available for a future week.",
        )
    week_end = week_start + timedelta(days=4)
    as_of_date = min(today, week_end)
    submissions = (
        db.query(StudentSubmission)
        .options(joinedload(StudentSubmission.mentor).joinedload(Mentor.user))
        .filter(
            StudentSubmission.student_id == student.id,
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

    days = []
    current_day = week_start
    while current_day <= as_of_date:
        submission = submissions_by_date.get(current_day)
        submission_status = (
            (submission.status or "SUBMITTED").upper()
            if submission
            else "MISSED"
        )
        if submission_status == "REVISION_REQUIRED":
            day_status = "REVISION_REQUIRED"
        elif submission:
            day_status = submission_status
        else:
            day_status = "MISSED"
        days.append({
            "date": current_day,
            "day_of_week": current_day.strftime("%A"),
            "status": day_status,
            "submission": _submission_item(submission) if submission else None,
        })
        current_day += timedelta(days=1)

    completed_days = sum(
        day["status"] not in {"MISSED", "REVISION_REQUIRED"}
        for day in days
    )
    assigned_days = len(days)
    return {
        "student_id": student.id,
        "year": year,
        "week": week,
        "week_start": week_start,
        "week_end": week_end,
        "assigned_days": assigned_days,
        "completed_days": completed_days,
        "missed_days": assigned_days - completed_days,
        "days": days,
    }


def get_assigned_student_submission_proof(
    db: Session,
    mentor_user: User,
    submission_id: int,
    attempt_number: int | None,
) -> tuple[Path, str]:
    mentor = _get_mentor_record(db, mentor_user)
    submission = db.get(StudentSubmission, submission_id)
    if submission is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found.",
        )
    _get_assigned_student(db, mentor, submission.student_id)

    if attempt_number is None:
        proof_name = submission.proof_filename
        storage_name = submission.proof_storage_name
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
        proof_name = attempt.proof_filename
        storage_name = attempt.proof_storage_name

    proof_path = (UPLOAD_DIRECTORY / storage_name).resolve()
    upload_directory = UPLOAD_DIRECTORY.resolve()
    if upload_directory not in proof_path.parents or not proof_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission proof file not found.",
        )
    return proof_path, proof_name


def review_submission(
    db: Session,
    mentor_user: User,
    submission_id: int,
    review: ReviewSubmissionRequest,
) -> dict:
    mentor = _get_mentor_record(db, mentor_user)
    submission = (
        db.query(StudentSubmission)
        .filter(StudentSubmission.id == submission_id)
        .with_for_update()
        .first()
    )
    if submission is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found.",
        )
    student = _get_assigned_student(db, mentor, submission.student_id)
    now = _utc_now()

    if review.decision == ReviewDecision.ACCEPTED:
        submission.status = "APPROVED"
        submission.resubmit_until = None
        allow_resubmission = False
    else:
        submission.status = "REVISION_REQUIRED"
        allow_resubmission = review.allow_resubmission
        submission.resubmit_until = (
            now + timedelta(days=1) if allow_resubmission else None
        )
    submission.review_feedback = review.feedback
    submission.reviewed_by = mentor.id
    submission.reviewed_at = now

    current_attempt = (
        db.query(StudentSubmissionAttempt)
        .filter(
            StudentSubmissionAttempt.submission_id == submission.id,
            StudentSubmissionAttempt.attempt_number
            == submission.attempt_number,
        )
        .first()
    )
    if current_attempt is None:
        current_attempt = StudentSubmissionAttempt(
            submission_id=submission.id,
            attempt_number=submission.attempt_number,
            title=submission.title,
            description=submission.description,
            proof_filename=submission.proof_filename,
            proof_storage_name=submission.proof_storage_name,
            submitted_at=submission.submitted_at,
            status=submission.status,
        )
        db.add(current_attempt)
    current_attempt.status = submission.status
    current_attempt.review_feedback = submission.review_feedback
    current_attempt.reviewed_by = mentor.id
    current_attempt.reviewed_at = now
    current_attempt.resubmit_until = submission.resubmit_until

    label = (
        "accepted"
        if review.decision == ReviewDecision.ACCEPTED
        else "rejected"
    )
    notification_message = (
        f"Your work for {submission.submission_date.isoformat()} was {label}."
    )
    if review.feedback:
        notification_message = f"{notification_message} Feedback: {review.feedback}"
    if allow_resubmission and submission.resubmit_until:
        notification_message = (
            f"{notification_message} You may resubmit until "
            f"{submission.resubmit_until.replace(tzinfo=timezone.utc).isoformat()}."
        )
    db.add(
        Notification(
            recipient_user_id=student.user_id,
            submission_id=submission.id,
            event_type=f"SUBMISSION_{review.decision.value}",
            message=notification_message,
            created_at=now,
        )
    )
    try:
        db.commit()
        db.refresh(submission)
    except Exception:
        db.rollback()
        raise

    return {
        "submission_id": submission.id,
        "decision": review.decision.value,
        "status": submission.status,
        "feedback": submission.review_feedback,
        "allow_resubmission": allow_resubmission,
        "resubmit_until": _api_datetime(submission.resubmit_until),
        "reviewed_at": _api_datetime(submission.reviewed_at),
    }


def list_notifications(
    db: Session,
    user: User,
    limit: int,
    unread_only: bool,
) -> list[dict]:
    query = db.query(Notification).filter(
        Notification.recipient_user_id == user.id
    )
    if unread_only:
        query = query.filter(Notification.read_at.is_(None))
    rows = (
        query.order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": item.id,
            "event_type": item.event_type,
            "message": item.message,
            "submission_id": item.submission_id,
            "created_at": _api_datetime(item.created_at),
            "read_at": _api_datetime(item.read_at),
        }
        for item in rows
    ]


def mark_notification_read(
    db: Session,
    user: User,
    notification_id: int,
) -> datetime:
    notification = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.recipient_user_id == user.id,
        )
        .first()
    )
    if notification is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )
    if notification.read_at is None:
        notification.read_at = _utc_now()
        db.commit()
        db.refresh(notification)
    return _api_datetime(notification.read_at)
