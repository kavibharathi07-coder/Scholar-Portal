from datetime import date, datetime
from enum import Enum

from pydantic import BaseModel, Field

from app.schemas.student_submission import StudentSubmissionData


class StudentInfo(BaseModel):
    id: int = Field(..., gt=0)
    name: str = Field(..., min_length=1)
    department: str = Field(..., min_length=1)
    mentor: str = Field(..., min_length=1)


class StudentDayStatus(str, Enum):
    OPEN = "open"
    SUBMITTED = "submitted"
    APPROVED = "approved"
    REVISION_REQUIRED = "revision_required"
    RESUBMISSION_OPEN = "resubmission_open"
    REVISION_OVERDUE = "revision_overdue"
    MISSED = "missed"


class StudentWeekProgress(BaseModel):
    completed_days: int = Field(..., ge=0)
    elapsed_days: int = Field(..., ge=0)
    completion_percentage: float = Field(..., ge=0.0, le=100.0)


class StudentWeekDay(BaseModel):
    date: date
    day_of_week: str
    status: StudentDayStatus
    submission: StudentSubmissionData | None = None
    deadline: datetime | None = None
    can_submit: bool = False
    can_resubmit: bool = False
    review_feedback: str | None = None


class CurrentWeekData(BaseModel):
    week_start: date
    week_end: date
    as_of_date: date
    progress: StudentWeekProgress
    days: list[StudentWeekDay]


class StudentDashboardData(BaseModel):
    student: StudentInfo
    current_week: CurrentWeekData


class StudentDashboardResponse(BaseModel):
    success: bool = True
    data: StudentDashboardData
