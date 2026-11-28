from typing import Any
from pydantic import BaseModel, ConfigDict, Field


class MentorInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int = Field(..., gt=0)
    name: str = Field(..., min_length=1, max_length=100)


class MentorDashboardStats(BaseModel):
    total_students: int = Field(..., ge=0)
    active_tasks: int = Field(..., ge=0)
    pending_reviews: int = Field(..., ge=0)
    overdue_tasks: int = Field(..., ge=0)


class MentorDashboardData(BaseModel):
    mentor: MentorInfo
    stats: MentorDashboardStats
    recent_students: list[dict[str, Any]] = Field(default_factory=list)
    recent_submissions: list[dict[str, Any]] = Field(default_factory=list)
    recent_activity: list[dict[str, Any]] = Field(default_factory=list)


class MentorDashboardResponse(BaseModel):
    success: bool = True
    data: MentorDashboardData