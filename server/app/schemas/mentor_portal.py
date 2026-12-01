from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.mentor_review import ReviewDecision
from app.schemas.student_dashboard import StudentDashboardData
from app.schemas.student_profile import StudentProfileData


class MentorInfo(BaseModel):
    id: int = Field(..., gt=0)
    name: str
    email: EmailStr


class MentorDaySummary(BaseModel):
    date: date
    day_of_week: str
    total_students: int = Field(..., ge=0)
    submitted_count: int = Field(..., ge=0)
    missing_count: int = Field(..., ge=0)


class MentorDashboardData(BaseModel):
    mentor: MentorInfo
    week_start: date
    week_end: date
    as_of_date: date
    total_students: int = Field(..., ge=0)
    days: list[MentorDaySummary]


class MentorDashboardResponse(BaseModel):
    success: bool = True
    data: MentorDashboardData


class MentorStudentItem(BaseModel):
    student_id: int = Field(..., gt=0)
    name: str
    email: EmailStr
    department: str
    year: int
    assigned_at: datetime


class MentorStudentsResponse(BaseModel):
    success: bool = True
    data: list[MentorStudentItem]


class AddStudentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class ReassignStudentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mentor_email: EmailStr


class AssignmentResponseData(BaseModel):
    student_id: int = Field(..., gt=0)
    student_email: EmailStr
    mentor_id: int = Field(..., gt=0)
    mentor_email: EmailStr
    assigned_at: datetime


class AssignmentResponse(BaseModel):
    success: bool = True
    message: str
    data: AssignmentResponseData


class AssignmentHistoryItem(BaseModel):
    mentor_email: EmailStr
    assigned_at: datetime
    unassigned_at: datetime | None = None


class AssignmentHistoryResponse(BaseModel):
    success: bool = True
    data: list[AssignmentHistoryItem]


class MentorSubmissionData(BaseModel):
    submission_id: int = Field(..., gt=0)
    submission_date: date
    title: str
    description: str
    proof_filename: str
    proof_url: str
    submitted_at: datetime
    attempt_number: int = Field(..., ge=1)
    status: str
    review_feedback: str | None = None
    resubmit_until: datetime | None = None


class MentorDayStudentItem(BaseModel):
    student_id: int = Field(..., gt=0)
    name: str
    email: EmailStr
    department: str
    submission: MentorSubmissionData | None = None


class MentorDayStudentsResponse(BaseModel):
    success: bool = True
    date: date
    status: str
    total_students: int = Field(..., ge=0)
    submitted_count: int = Field(..., ge=0)
    missing_count: int = Field(..., ge=0)
    data: list[MentorDayStudentItem]


class MentorStudentDashboardResponse(BaseModel):
    success: bool = True
    data: StudentDashboardData


class MentorStudentProfileResponse(BaseModel):
    success: bool = True
    data: StudentProfileData


class MentorHistoryDay(BaseModel):
    date: date
    day_of_week: str
    status: str
    submission: MentorSubmissionData | None = None


class MentorStudentHistoryData(BaseModel):
    student_id: int = Field(..., gt=0)
    year: int = Field(..., ge=1, le=9999)
    week: int = Field(..., ge=1, le=53)
    week_start: date
    week_end: date
    assigned_days: int = Field(..., ge=0, le=5)
    completed_days: int = Field(..., ge=0, le=5)
    missed_days: int = Field(..., ge=0, le=5)
    days: list[MentorHistoryDay]


class MentorStudentHistoryResponse(BaseModel):
    success: bool = True
    data: MentorStudentHistoryData


class NotificationItem(BaseModel):
    id: int = Field(..., gt=0)
    event_type: str
    message: str
    submission_id: int | None = None
    created_at: datetime
    read_at: datetime | None = None


class NotificationsResponse(BaseModel):
    success: bool = True
    data: list[NotificationItem]


class MarkNotificationReadResponse(BaseModel):
    success: bool = True
    notification_id: int = Field(..., gt=0)
    read_at: datetime


class ReviewFeedbackOptionsResponse(BaseModel):
    success: bool = True
    data: list[str]
