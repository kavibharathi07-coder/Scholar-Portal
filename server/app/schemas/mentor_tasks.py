from datetime import date
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field, field_validator


class TaskPriority(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class AssignedTaskStatus(str, Enum):
    ASSIGNED = "ASSIGNED"


class CreateTaskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=2000)
    assigned_student_ids: list[int] = Field(..., min_length=1)
    due_date: date
    priority: TaskPriority = TaskPriority.MEDIUM

    @field_validator("title", "description", mode="before")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace.")
        return cleaned

    @field_validator("assigned_student_ids")
    @classmethod
    def validate_student_ids(cls, ids: list[int]) -> list[int]:
        deduped: list[int] = []
        seen: set[int] = set()
        for student_id in ids:
            if student_id <= 0:
                raise ValueError("Each student ID must be a positive integer.")
            if student_id not in seen:
                seen.add(student_id)
                deduped.append(student_id)
        return deduped


class CreatedTaskData(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    task_id: int = Field(..., gt=0)
    assigned_count: int = Field(..., ge=1)
    status: AssignedTaskStatus = AssignedTaskStatus.ASSIGNED


class CreateTaskResponse(BaseModel):
    success: bool = True
    message: str = "Task assigned successfully"
    data: CreatedTaskData