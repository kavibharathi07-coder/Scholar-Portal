# from typing import Any
# from fastapi import APIRouter, Depends, HTTPException, status, Query, Body, Path
# from sqlalchemy.orm import Session

# from app.db.session import get_db
# from app.dependancies.auth import get_current_user
# from app.models.User import User
# from app.schemas.mentor_dashboard import (
#     MentorDashboardData,
#     MentorDashboardResponse,
# )

# from app.schemas.mentor_students import (
#     MentorStudentItem,
#     MentorStudentsResponse,
# )

# from app.schemas.mentor_tasks import (
#     CreatedTaskData,
#     CreateTaskRequest,
#     CreateTaskResponse,
# )

# from app.schemas.mentor_assigned_tasks import (
#     MentorAssignedTaskItem,
#     MentorAssignedTasksResponse,
#     MentorTaskPriority,
# )

# from app.schemas.mentor_submissions import (
#     MentorSubmissionItem,
#     MentorSubmissionsResponse,
#     MentorSubmissionStatus,
# )

# from app.schemas.mentor_review import (
#     ReviewedSubmissionData,
#     ReviewSubmissionRequest,
#     ReviewSubmissionResponse,
# )

# from app.dependancies.mentor import (
#     _require_mentor,
#     get_mentor_dashboard_data,
#     fetch_mentor_students,
#     create_mentor_task,
#     fetch_mentor_tasks,
#     fetch_mentor_submissions,
#     review_student_submission,
# )


# router = APIRouter(prefix="/mentor", tags=["mentor"])



# @router.get("/dashboard", response_model=MentorDashboardResponse)
# def get_mentor_dashboard(
#     db: Session = Depends(get_db),
#     current_user: User = Depends(_require_mentor),
# ) -> MentorDashboardResponse:
#     dashboard_data = get_mentor_dashboard_data(db=db, mentor=current_user)
#     validated_data = MentorDashboardData.model_validate(dashboard_data)
#     return MentorDashboardResponse(success=True, data=validated_data)



# @router.get("/students", response_model=MentorStudentsResponse)
# def get_mentor_students(
#     search: str | None = Query(default=None, min_length=1, max_length=100),
#     page: int = Query(default=1, ge=1),
#     limit: int = Query(default=10, ge=1, le=100),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(_require_mentor),
# ) -> MentorStudentsResponse:
#     cleaned_search = search.strip() if search is not None else None
#     if search is not None and not cleaned_search:
#         cleaned_search = None

#     raw_students = fetch_mentor_students(
#         db=db,
#         mentor=current_user,
#         search=cleaned_search,
#         page=page,
#         limit=limit,
#     )
#     validated_students = [
#         MentorStudentItem.model_validate(item) for item in raw_students
#     ]
#     return MentorStudentsResponse(success=True, data=validated_students)



# @router.post(
#     "/tasks",
#     response_model=CreateTaskResponse,
#     status_code=status.HTTP_201_CREATED,
# )
# def post_mentor_task(
#     payload: CreateTaskRequest | None = Body(default=None),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(_require_mentor),
# ) -> CreateTaskResponse:
#     if payload is None:
#         raise HTTPException(
#             status_code=status.HTTP_400_BAD_REQUEST,
#             detail="Request body is required.",
#         )

#     created_task = create_mentor_task(
#         db=db,
#         mentor=current_user,
#         task_data=payload,
#     )
#     validated_data = CreatedTaskData.model_validate(created_task)
#     return CreateTaskResponse(
#         success=True,
#         message="Task assigned successfully",
#         data=validated_data,
#     )



# @router.get("/tasks", response_model=MentorAssignedTasksResponse)
# def get_mentor_tasks(
#     priority: MentorTaskPriority | None = Query(default=None),
#     page: int = Query(default=1, ge=1),
#     limit: int = Query(default=10, ge=1, le=100),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(_require_mentor),
# ) -> MentorAssignedTasksResponse:
#     raw_tasks = fetch_mentor_tasks(
#         db=db,
#         mentor=current_user,
#         priority=priority,
#         page=page,
#         limit=limit,
#     )
#     validated_tasks = [
#         MentorAssignedTaskItem.model_validate(item) for item in raw_tasks
#     ]
#     return MentorAssignedTasksResponse(success=True, data=validated_tasks)



# @router.get("/submissions", response_model=MentorSubmissionsResponse)
# def get_mentor_submissions(
#     submission_status: MentorSubmissionStatus | None = Query(
#         default=None, alias="status"
#     ),
#     student_id: int | None = Query(default=None, gt=0),
#     page: int = Query(default=1, ge=1),
#     limit: int = Query(default=10, ge=1, le=100),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(_require_mentor),
# ) -> MentorSubmissionsResponse:
#     raw_submissions = fetch_mentor_submissions(
#         db=db,
#         mentor=current_user,
#         submission_status=submission_status,
#         student_id=student_id,
#         page=page,
#         limit=limit,
#     )
#     validated_submissions = [
#         MentorSubmissionItem.model_validate(item) for item in raw_submissions
#     ]
#     return MentorSubmissionsResponse(success=True, data=validated_submissions)



# @router.patch(
#     "/submissions/{submission_id}/review",
#     response_model=ReviewSubmissionResponse,
# )
# def patch_submission_review(
#     submission_id: int = Path(..., gt=0),
#     payload: ReviewSubmissionRequest | None = Body(default=None),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(_require_mentor),
# ) -> ReviewSubmissionResponse:
#     if payload is None:
#         raise HTTPException(
#             status_code=status.HTTP_400_BAD_REQUEST,
#             detail="Request body is required.",
#         )

#     reviewed_data = review_student_submission(
#         db=db,
#         mentor=current_user,
#         submission_id=submission_id,
#         review_data=payload,
#     )
#     validated_data = ReviewedSubmissionData.model_validate(reviewed_data)
#     return ReviewSubmissionResponse(
#         success=True,
#         message="Submission reviewed successfully",
#         data=validated_data,
#     )