# from fastapi import Depends, HTTPException, Request, status
# from sqlalchemy.orm import Session

# from app.dependancies.auth import get_current_user
# from app.models import User

# def _require_mentor(
#     request: Request,
#     current_user: User = Depends(get_current_user),
# ) -> User:
#     if not request.cookies.get("access_token"):
#         raise HTTPException(
#             status_code=status.HTTP_401_UNAUTHORIZED,
#             detail="Authentication token missing in cookie.",
#         )

#     if current_user is None:
#         raise HTTPException(
#             status_code=status.HTTP_401_UNAUTHORIZED,
#             detail="Invalid or expired token.",
#         )

#     if (current_user.role or "").strip().lower() != "mentor":
#         raise HTTPException(
#             status_code=status.HTTP_403_FORBIDDEN,
#             detail="Mentor access required.",
#         )

#     email = (current_user.email or "").strip().lower()
#     if not email.endswith("@rajalakshmi.edu.in"):
#         raise HTTPException(
#             status_code=status.HTTP_403_FORBIDDEN,
#             detail="Official @rajalakshmi.edu.in account required.",
#         )

#     if getattr(current_user, "is_active", True) is False:
#         raise HTTPException(
#             status_code=status.HTTP_403_FORBIDDEN,
#             detail="Account is inactive.",
#         )

#     return current_user


# def get_mentor_dashboard_data(db: Session, mentor: User) -> dict[str, Any]:
#     """Implement DB queries and aggregation for the mentor dashboard."""
#     raise NotImplementedError("Implement get_mentor_dashboard_data")

# def fetch_mentor_students(
#     db: Session,
#     mentor: User,
#     search: str | None = None,
#     page: int = 1,
#     limit: int = 10,
# ) -> list[dict[str, Any]]:
#     """Implement DB query returning students assigned to this mentor with optional search and pagination."""
#     raise NotImplementedError("Implement fetch_mentor_students")

# def create_mentor_task(
#     db: Session,
#     mentor: User,
#     task_data: CreateTaskRequest,
# ) -> dict[str, Any]:
#     """Implement atomic creation of the task and its student assignments in DB."""
#     raise NotImplementedError("Implement create_mentor_task")

# def fetch_mentor_tasks(
#     db: Session,
#     mentor: User,
#     priority: MentorTaskPriority | None = None,
#     page: int = 1,
#     limit: int = 10,
# ) -> list[dict[str, Any]]:
#     """Implement DB query returning tasks created by this mentor with optional priority filter and pagination."""
#     raise NotImplementedError("Implement fetch_mentor_tasks")

# def fetch_mentor_submissions(
#     db: Session,
#     mentor: User,
#     submission_status: MentorSubmissionStatus | None = None,
#     student_id: int | None = None,
#     page: int = 1,
#     limit: int = 10,
# ) -> list[dict[str, Any]]:
#     """Implement DB query returning submissions for tasks belonging to this mentor."""
#     raise NotImplementedError("Implement fetch_mentor_submissions")

# def review_student_submission(
#     db: Session,
#     mentor: User,
#     submission_id: int,
#     review_data: ReviewSubmissionRequest,
# ) -> dict[str, Any]:
#     """Implement submission ownership check, status/feedback/score update, and DB commit."""
#     raise NotImplementedError("Implement review_student_submission")

