from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field


class MentorSubmissionStatus(str, Enum):
    SUBMITTED = "SUBMITTED"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class MentorSubmissionItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    submission_id: int = Field(..., gt=0)
    task_id: int = Field(..., gt=0)
    task_title: str = Field(..., min_length=1, max_length=200)
    student_id: int = Field(..., gt=0)
    student_name: str = Field(..., min_length=1, max_length=100)
    comment: str | None = None
    file_url: str | None = None
    status: MentorSubmissionStatus
    submitted_at: datetime | None = None


class MentorSubmissionsResponse(BaseModel):
    success: bool = True
    data: list[MentorSubmissionItem] = Field(default_factory=list)