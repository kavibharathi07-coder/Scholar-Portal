from enum import Enum
from pydantic import BaseModel, ConfigDict, Field, field_validator


class ReviewDecision(str, Enum):
    APPROVED = "APPROVED"
    REVISION_REQUIRED = "REVISION_REQUIRED"


class ReviewedSubmissionStatus(str, Enum):
    APPROVED = "APPROVED"
    REVISION_REQUIRED = "REVISION_REQUIRED"


class ReviewSubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: ReviewDecision
    feedback: str = Field(..., min_length=1, max_length=2000)
    score: int | float = Field(..., ge=0, le=100)

    @field_validator("feedback", mode="before")
    @classmethod
    def strip_feedback(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Feedback cannot be empty or whitespace.")
        return cleaned


class ReviewedSubmissionData(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    submission_id: int = Field(..., gt=0)
    status: ReviewedSubmissionStatus
    reviewed_by: int = Field(..., gt=0)


class ReviewSubmissionResponse(BaseModel):
    success: bool = True
    message: str = "Submission reviewed successfully"
    data: ReviewedSubmissionData