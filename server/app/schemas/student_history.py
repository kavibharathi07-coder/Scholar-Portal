from datetime import date

from pydantic import BaseModel, Field


class StudentHistoryWeek(BaseModel):
    week: int = Field(..., ge=1, le=53)
    week_start: date
    week_end: date
    assigned_days: int = Field(default=5, ge=5, le=5)
    completed_days: int = Field(..., ge=0, le=5)
    missed_days: int = Field(..., ge=0, le=5)


class StudentHistoryData(BaseModel):
    year: int = Field(..., ge=1, le=9999)
    month: int = Field(..., ge=1, le=12)
    weeks: list[StudentHistoryWeek]


class StudentHistoryResponse(BaseModel):
    success: bool = True
    data: StudentHistoryData
