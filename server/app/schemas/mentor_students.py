from pydantic import BaseModel, ConfigDict, Field


class MentorStudentItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    student_id: int = Field(..., gt=0)
    name: str = Field(..., min_length=1, max_length=100)
    department: str = Field(..., min_length=1, max_length=50)
    total_tasks: int = Field(..., ge=0)
    completed_tasks: int = Field(..., ge=0)
    pending_tasks: int = Field(..., ge=0)
    progress_percentage: float = Field(..., ge=0.0, le=100.0)


class MentorStudentsResponse(BaseModel):
    success: bool = True
    data: list[MentorStudentItem] = Field(default_factory=list)