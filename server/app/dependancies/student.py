
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.dependancies.auth import get_current_user
from app.models.User import User
from app.db.session import get_db

from app.services.student_service import (
    get_student_dashboard_data,
    fetch_student_profile,
    update_student_profile,
    fetch_student_tasks,
    submit_student_task,
    fetch_student_progress,
)


def _require_student(
    request: Request,
    current_user: User = Depends(get_current_user),
) -> User:
    if not request.cookies.get("access_token"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token missing in cookie.",
        )

    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    if (current_user.role or "").strip().lower() != "student":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student access required.",
        )

    email = (current_user.email or "").strip().lower()

    if not email.endswith("@rajalakshmi.edu.in"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Official @rajalakshmi.edu.in account required.",
        )

    if getattr(current_user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive.",
        )

    return current_user
