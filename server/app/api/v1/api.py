from fastapi import APIRouter

from app.api.v1.endpoints import auth, health, mentor, notification, student_dashboard

api_router = APIRouter()

api_router.include_router(
    health.router,
    tags=["health"],
)

api_router.include_router(auth.router, tags=["auth"])
api_router.include_router(student_dashboard.router, tags=["student"])
api_router.include_router(mentor.router, tags=["mentor"])
api_router.include_router(notification.router, tags=["notification"])