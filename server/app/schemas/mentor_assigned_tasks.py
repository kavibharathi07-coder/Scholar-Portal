from datetime import date
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field


class MentorTaskPriority(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class MentorTaskOverviewStatus(str, Enum):
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    OVERDUE = "OVERDUE"


class MentorAssignedTaskItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    task_id: int = Field(..., gt=0)
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=2000)
    due_date: date
    priority: MentorTaskPriority = MentorTaskPriority.MEDIUM
    status: MentorTaskOverviewStatus | None = None
    assigned_count: int = Field(default=0, ge=0)
    submitted_count: int = Field(default=0, ge=0)
    approved_count: int = Field(default=0, ge=0)


class MentorAssignedTasksResponse(BaseModel):
    success: bool = True
    data: list[MentorAssignedTaskItem] = Field(default_factory=list)