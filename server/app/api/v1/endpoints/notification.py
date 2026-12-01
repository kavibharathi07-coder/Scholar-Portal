from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependancies.auth import get_current_user
from app.models.User import User
from app.schemas.mentor_portal import (
    MarkNotificationReadResponse,
    NotificationsResponse,
)
from app.services.mentor_service import list_notifications, mark_notification_read


router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=NotificationsResponse)
def get_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return {
        "success": True,
        "data": list_notifications(
            db=db,
            user=current_user,
            limit=limit,
            unread_only=unread_only,
        ),
    }


@router.patch(
    "/{notification_id}/read",
    response_model=MarkNotificationReadResponse,
)
def patch_notification_read(
    notification_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    read_at = mark_notification_read(
        db=db,
        user=current_user,
        notification_id=notification_id,
    )
    return {
        "success": True,
        "notification_id": notification_id,
        "read_at": read_at,
    }
