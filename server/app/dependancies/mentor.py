from fastapi import Depends, HTTPException, status

from app.dependancies.auth import get_current_user
from app.models.User import User


def _require_mentor(
    current_user: User = Depends(get_current_user),
) -> User:
    if (current_user.role or "").strip().lower() != "mentor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Mentor access required.",
        )

    email = (current_user.email or "").strip().lower()
    if not email.endswith("@rajalakshmi.edu.in"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Official @rajalakshmi.edu.in account required.",
        )

    return current_user
