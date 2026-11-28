from datetime import datetime, timedelta, timezone
import tempfile
import unittest
from pathlib import Path

import jwt
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.api.v1.endpoints.student_dashboard import (
    MAX_SUBMISSION_FILE_BYTES,
    router,
)
from app.db.session import Base, get_db
from app.models.User import User
from app.models.student import Student
from app.models.weekly_submission import WeeklySubmission
from app.services import student_service


class StudentDashboardEndpointTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

        user = User(
            name="Test Student",
            email="student@rajalakshmi.edu.in",
            password_hash="unused",
            role="student",
        )
        self.db.add(user)
        self.db.flush()
        self.student_record = Student(
            user_id=user.id,
            department="Computer Science",
            year=3,
        )
        self.db.add(self.student_record)
        self.db.flush()
        self.task = WeeklySubmission(
            student_id=self.student_record.id,
            week_number=1,
            year=2026,
        )
        self.db.add(self.task)
        self.db.commit()
        self.user_id = user.id

        app = FastAPI()
        app.include_router(router, prefix="/api/v1")

        def override_db():
            with Session(self.engine) as db:
                yield db

        app.dependency_overrides[get_db] = override_db
        self.client = TestClient(app)
        token = jwt.encode(
            {
                "sub": str(self.user_id),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            },
            settings.SECRET_KEY,
            algorithm=settings.ALGORITHM,
        )
        self.client.cookies.set("access_token", token)
        self.original_upload_directory = student_service.UPLOAD_DIRECTORY
        self.temp_upload_directory = tempfile.TemporaryDirectory()
        student_service.UPLOAD_DIRECTORY = Path(self.temp_upload_directory.name)

    def tearDown(self):
        self.client.close()
        student_service.UPLOAD_DIRECTORY = self.original_upload_directory
        self.temp_upload_directory.cleanup()
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_dashboard_tasks_profile_and_progress_use_database_records(self):
        dashboard = self.client.get("/api/v1/student/dashboard")
        tasks = self.client.get("/api/v1/student/tasks")
        profile = self.client.get("/api/v1/student/profile")
        progress = self.client.get("/api/v1/student/progress")

        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.json()["data"]["stats"]["pending_tasks"], 1)
        self.assertEqual(tasks.status_code, 200)
        self.assertEqual(tasks.json()["data"][0]["status"], "ASSIGNED")
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.json()["data"]["email"], "student@rajalakshmi.edu.in")
        self.assertEqual(progress.status_code, 200)
        self.assertEqual(progress.json()["data"]["total_tasks"], 1)

    def test_dashboard_requires_authenticated_student_cookie(self):
        self.client.cookies.clear()

        response = self.client.get("/api/v1/student/dashboard")

        self.assertEqual(response.status_code, 401)

    def test_profile_returns_user_data_when_student_record_is_missing(self):
        user = User(
            name="Profile Only Student",
            email="profile-only@rajalakshmi.edu.in",
            password_hash="unused",
            role="student",
        )
        self.db.add(user)
        self.db.commit()

        token = jwt.encode(
            {
                "sub": str(user.id),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            },
            settings.SECRET_KEY,
            algorithm=settings.ALGORITHM,
        )
        self.client.cookies.set("access_token", token)

        response = self.client.get("/api/v1/student/profile")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["id"], user.id)
        self.assertEqual(response.json()["data"]["name"], user.name)
        self.assertIsNone(response.json()["data"]["department"])
        self.assertIsNone(response.json()["data"]["year"])
        self.assertIsNone(response.json()["data"]["mentor"])

    def test_profile_patch_persists_supported_fields(self):
        response = self.client.patch(
            "/api/v1/student/profile",
            json={"name": "Updated Student", "department": "Engineering", "year": 4},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["name"], "Updated Student")
        self.assertEqual(response.json()["data"]["department"], "Engineering")
        self.assertEqual(self.db.get(User, self.user_id).name, "Updated Student")

    def test_submission_is_saved_and_missing_task_remains_404(self):
        response = self.client.post(
            f"/api/v1/student/tasks/{self.task.id}/submissions",
            data={"comment": "Work completed"},
            files={"file": ("work.pdf", b"pdf content", "application/pdf")},
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["data"]["status"], "SUBMITTED")
        self.assertEqual(len(list(Path(self.temp_upload_directory.name).iterdir())), 1)
        tasks = self.client.get("/api/v1/student/tasks")
        self.assertEqual(tasks.json()["data"][0]["status"], "SUBMITTED")

        missing_task = self.client.post(
            "/api/v1/student/tasks/99999/submissions",
            data={"comment": "Work completed"},
            files={"file": ("work.pdf", b"pdf content", "application/pdf")},
        )
        self.assertEqual(missing_task.status_code, 404)

    def test_submission_rejects_oversized_file(self):
        response = self.client.post(
            f"/api/v1/student/tasks/{self.task.id}/submissions",
            data={"comment": "Work completed"},
            files={
                "file": (
                    "work.pdf",
                    b"x" * (MAX_SUBMISSION_FILE_BYTES + 1),
                    "application/pdf",
                )
            },
        )

        self.assertEqual(response.status_code, 413)


if __name__ == "__main__":
    unittest.main()
