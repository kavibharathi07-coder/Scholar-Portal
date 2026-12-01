from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ReviewDecision(str, Enum):
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


class ReviewSubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: ReviewDecision
    feedback: str | None = Field(default=None, max_length=2000)
    allow_resubmission: bool = False

    @field_validator("feedback", mode="before")
    @classmethod
    def strip_feedback(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_decision_fields(self):
        if self.decision == ReviewDecision.REJECTED and not self.feedback:
            raise ValueError("Feedback is required when rejecting work.")
        if self.decision == ReviewDecision.ACCEPTED and self.allow_resubmission:
            raise ValueError("Resubmission can only be allowed for rejected work.")
        return self


class ReviewedSubmissionData(BaseModel):
    submission_id: int = Field(..., gt=0)
    decision: ReviewDecision
    status: str
    feedback: str | None = None
    allow_resubmission: bool
    resubmit_until: datetime | None = None
    reviewed_at: datetime


class ReviewSubmissionResponse(BaseModel):
    success: bool = True
    message: str = "Submission review saved."
    data: ReviewedSubmissionData
