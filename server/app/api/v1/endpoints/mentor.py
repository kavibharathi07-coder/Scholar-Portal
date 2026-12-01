from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependancies.mentor import _require_mentor
from app.models.User import User
from app.schemas.mentor_portal import (
    AddStudentRequest,
    AssignmentHistoryResponse,
    AssignmentResponse,
    MentorDashboardResponse,
    MentorDayStudentsResponse,
    MentorStudentDashboardResponse,
    MentorStudentHistoryResponse,
    MentorStudentProfileResponse,
    MentorStudentsResponse,
    ReassignStudentRequest,
    ReviewFeedbackOptionsResponse,
)
from app.schemas.mentor_review import (
    ReviewSubmissionRequest,
    ReviewSubmissionResponse,
)
from app.services.mentor_service import (
    REVIEW_FEEDBACK_OPTIONS,
    assign_student,
    fetch_assignment_history,
    get_assigned_student_dashboard,
    get_assigned_student_history,
    get_assigned_student_profile,
    get_assigned_student_submission_proof,
    get_mentor_dashboard,
    get_mentor_day_students,
    list_mentor_students,
    reassign_student,
    remove_student,
    review_submission,
)


router = APIRouter(prefix="/mentor", tags=["mentor"])


@router.get("/dashboard", response_model=MentorDashboardResponse)
def get_dashboard(
    week_start: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        "data": get_mentor_dashboard(
            db=db,
            mentor_user=current_user,
            week_start=week_start,
        ),
    }


@router.get("/students", response_model=MentorStudentsResponse)
def get_students(
    search: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        "data": list_mentor_students(
            db=db,
            mentor_user=current_user,
            search=search.strip() if search else None,
            page=page,
            limit=limit,
        ),
    }


@router.post(
    "/students",
    response_model=AssignmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_student(
    payload: AddStudentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    assignment = assign_student(
        db=db,
        mentor_user=current_user,
        email=str(payload.email),
    )
    return {
        "success": True,
        "message": "Student assigned successfully.",
        "data": assignment,
    }


@router.delete("/students/{student_id}")
def delete_student_assignment(
    student_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    remove_student(
        db=db,
        mentor_user=current_user,
        student_id=student_id,
    )
    return {"success": True, "message": "Student assignment removed."}


@router.post(
    "/students/{student_id}/reassign",
    response_model=AssignmentResponse,
)
def post_student_reassignment(
    payload: ReassignStudentRequest,
    student_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    assignment = reassign_student(
        db=db,
        current_mentor_user=current_user,
        student_id=student_id,
        new_mentor_email=str(payload.mentor_email),
    )
    return {
        "success": True,
        "message": "Student reassigned successfully.",
        "data": assignment,
    }


@router.get(
    "/students/{student_id}/assignment-history",
    response_model=AssignmentHistoryResponse,
)
def get_student_assignment_history(
    student_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        "data": fetch_assignment_history(
            db=db,
            mentor_user=current_user,
            student_id=student_id,
        ),
    }


@router.get("/days/{selected_date}/students", response_model=MentorDayStudentsResponse)
def get_day_students(
    selected_date: date,
    work_status: Literal["submitted", "missing"] = Query(
        default="submitted",
        alias="status",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        **get_mentor_day_students(
            db=db,
            mentor_user=current_user,
            selected_date=selected_date,
            work_status=work_status,
        ),
    }


@router.get(
    "/students/{student_id}/dashboard",
    response_model=MentorStudentDashboardResponse,
)
def get_student_dashboard(
    student_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        "data": get_assigned_student_dashboard(
            db=db,
            mentor_user=current_user,
            student_id=student_id,
        ),
    }


@router.get(
    "/students/{student_id}/profile",
    response_model=MentorStudentProfileResponse,
)
def get_student_profile(
    student_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        "data": get_assigned_student_profile(
            db=db,
            mentor_user=current_user,
            student_id=student_id,
        ),
    }


@router.get(
    "/students/{student_id}/history",
    response_model=MentorStudentHistoryResponse,
)
def get_student_history(
    student_id: int = Path(..., gt=0),
    year: int = Query(..., ge=1, le=9999),
    week: int = Query(..., ge=1, le=53),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    return {
        "success": True,
        "data": get_assigned_student_history(
            db=db,
            mentor_user=current_user,
            student_id=student_id,
            year=year,
            week=week,
        ),
    }


@router.get(
    "/submissions/{submission_id}/proof",
    response_class=FileResponse,
)
def get_submission_proof(
    submission_id: int = Path(..., gt=0),
    attempt_number: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    proof_path, filename = get_assigned_student_submission_proof(
        db=db,
        mentor_user=current_user,
        submission_id=submission_id,
        attempt_number=attempt_number,
    )
    return FileResponse(
        path=proof_path,
        media_type="application/pdf",
        filename=filename,
    )


@router.get(
    "/review-feedback-options",
    response_model=ReviewFeedbackOptionsResponse,
)
def get_review_feedback_options(
    current_user: User = Depends(_require_mentor),
):
    return {"success": True, "data": REVIEW_FEEDBACK_OPTIONS}


@router.patch(
    "/submissions/{submission_id}/review",
    response_model=ReviewSubmissionResponse,
)
def patch_submission_review(
    payload: ReviewSubmissionRequest,
    submission_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_mentor),
):
    reviewed = review_submission(
        db=db,
        mentor_user=current_user,
        submission_id=submission_id,
        review=payload,
    )
    return {
        "success": True,
        "message": "Submission review saved.",
        "data": reviewed,
    }
