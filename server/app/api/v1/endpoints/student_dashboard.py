from pathlib import Path as FilePath
from datetime import date

from fastapi import (
    APIRouter,
    Body,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependancies.student import _require_student
from app.models.User import User
from app.schemas.student_dashboard import (
    StudentDashboardData,
    StudentDashboardResponse,
)
from app.schemas.student_history import StudentHistoryData, StudentHistoryResponse
from app.schemas.student_profile import (
    StudentProfileData,
    StudentProfileResponse,
    StudentProfileUpdateRequest,
)
from app.schemas.student_submission import (
    StudentSubmissionData,
    StudentSubmissionResponse,
)
from app.services.student_service import (
    create_student_submission,
    create_student_resubmission,
    fetch_student_history,
    fetch_student_profile,
    get_student_dashboard_data,
    get_student_submission_proof as fetch_student_submission_proof,
    update_student_profile,
)


router = APIRouter(prefix="/student", tags=["student"])
MAX_SUBMISSION_FILE_BYTES = 10 * 1024 * 1024


def _clean_submission_text(title: str, description: str) -> tuple[str, str]:
    cleaned_title = title.strip()
    cleaned_description = description.strip()
    if not cleaned_title or not cleaned_description:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Title and description cannot be empty or whitespace.",
        )
    return cleaned_title, cleaned_description


async def _read_pdf_upload(file: UploadFile) -> bytes:
    filename = (file.filename or "").strip()
    if not filename or FilePath(filename).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A PDF proof file is required.",
        )

    file_bytes = await file.read(MAX_SUBMISSION_FILE_BYTES + 1)
    if len(file_bytes) > MAX_SUBMISSION_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File size exceeds the 10 MB limit.",
        )
    return file_bytes


@router.get("/dashboard", response_model=StudentDashboardResponse)
def get_student_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> StudentDashboardResponse:
    dashboard_data = get_student_dashboard_data(db=db, student=current_user)
    validated_data = StudentDashboardData.model_validate(dashboard_data)
    return StudentDashboardResponse(success=True, data=validated_data)


@router.get("/profile", response_model=StudentProfileResponse)
def get_student_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> StudentProfileResponse:
    profile_data = fetch_student_profile(db=db, student=current_user)
    validated_data = StudentProfileData.model_validate(profile_data)
    return StudentProfileResponse(success=True, data=validated_data)


@router.patch("/profile", response_model=StudentProfileResponse)
def patch_student_profile(
    payload: StudentProfileUpdateRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> StudentProfileResponse:
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Request body is required.",
        )

    updates = payload.model_dump(exclude_unset=True, exclude_none=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one valid field must be provided for update.",
        )

    updated_profile = update_student_profile(
        db=db,
        student=current_user,
        updates=updates,
    )
    validated_data = StudentProfileData.model_validate(updated_profile)
    return StudentProfileResponse(
        success=True,
        message="Profile updated successfully.",
        data=validated_data,
    )


@router.post(
    "/submissions",
    response_model=StudentSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_student_submission(
    title: str = Form(..., min_length=1, max_length=200),
    description: str = Form(..., min_length=1, max_length=5000),
    file: UploadFile = File(...),
    submission_date: date | None = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> StudentSubmissionResponse:
    try:
        cleaned_title, cleaned_description = _clean_submission_text(
            title,
            description,
        )
        file_bytes = await _read_pdf_upload(file)
        submission = create_student_submission(
            db=db,
            student=current_user,
            title=cleaned_title,
            description=cleaned_description,
            file=file,
            file_bytes=file_bytes,
            submission_date=submission_date,
        )
    finally:
        await file.close()

    validated_data = StudentSubmissionData.model_validate(submission)
    return StudentSubmissionResponse(
        success=True,
        data=validated_data,
    )


@router.post(
    "/submissions/{submission_id}/resubmissions",
    response_model=StudentSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_student_resubmission(
    submission_id: int = Path(..., gt=0),
    title: str = Form(..., min_length=1, max_length=200),
    description: str = Form(..., min_length=1, max_length=5000),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> StudentSubmissionResponse:
    try:
        cleaned_title, cleaned_description = _clean_submission_text(
            title,
            description,
        )
        file_bytes = await _read_pdf_upload(file)
        submission = create_student_resubmission(
            db=db,
            student=current_user,
            submission_id=submission_id,
            title=cleaned_title,
            description=cleaned_description,
            file=file,
            file_bytes=file_bytes,
        )
    finally:
        await file.close()

    validated_data = StudentSubmissionData.model_validate(submission)
    return StudentSubmissionResponse(
        success=True,
        message="Resubmission submitted successfully.",
        data=validated_data,
    )


@router.get("/history", response_model=StudentHistoryResponse)
def get_student_history(
    year: int = Query(..., ge=1, le=9999),
    month: int = Query(..., ge=1, le=12),
    week: int | None = Query(default=None, ge=1, le=53),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> StudentHistoryResponse:
    history = fetch_student_history(
        db=db,
        student=current_user,
        year=year,
        month=month,
        week=week,
    )
    validated_data = StudentHistoryData.model_validate(history)
    return StudentHistoryResponse(success=True, data=validated_data)


@router.get("/submissions/{submission_id}/proof")
def get_student_submission_proof(
    submission_id: int = Path(..., gt=0),
    attempt_number: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_student),
) -> FileResponse:
    proof_path, filename = fetch_student_submission_proof(
        db=db,
        student=current_user,
        submission_id=submission_id,
        attempt_number=attempt_number,
    )
    return FileResponse(
        path=proof_path,
        media_type="application/pdf",
        filename=filename,
    )
