from datetime import date, datetime

from pydantic import BaseModel, Field


class StudentSubmissionData(BaseModel):
    id: int = Field(..., gt=0)
    submission_date: date
    title: str
    description: str
    proof_filename: str
    proof_url: str
    submitted_at: datetime
    mentor: str | None = None
    status: str
    attempt_number: int = Field(..., ge=1)
    review_feedback: str | None = None
    resubmit_until: datetime | None = None


class StudentSubmissionResponse(BaseModel):
    success: bool = True
    message: str = "Daily work submitted successfully."
    data: StudentSubmissionData
