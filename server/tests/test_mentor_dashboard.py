from datetime import date, datetime, timedelta, timezone
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import jwt
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api.v1.endpoints.mentor import router as mentor_router
from app.api.v1.endpoints.notification import router as notification_router
from app.core.config import settings
from app.db.session import Base, get_db
from app.models.User import User
from app.models.mentor import Mentor
from app.models.notification import Notification
from app.models.student import Student
from app.models.student_mentor import StudentMentor, StudentMentorHistory
from app.models.student_submission import (
    StudentSubmission,
    StudentSubmissionAttempt,
)
from app.services import mentor_service, student_service


class MentorDashboardEndpointTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

        self.mentor_user, self.mentor = self._add_mentor(
            "First Mentor",
            "mentor@rajalakshmi.edu.in",
        )
        self.other_mentor_user, self.other_mentor = self._add_mentor(
            "Other Mentor",
            "othermentor@rajalakshmi.edu.in",
        )
        self.submitted_student_user, self.submitted_student = self._add_student(
            "Submitted Student",
            "submitted@rajalakshmi.edu.in",
            self.mentor,
        )
        self.missing_student_user, self.missing_student = self._add_student(
            "Missing Student",
            "missing@rajalakshmi.edu.in",
            self.mentor,
        )
        self.other_student_user, self.other_student = self._add_student(
            "Other Student",
            "otherstudent@rajalakshmi.edu.in",
            self.other_mentor,
        )
        self.unassigned_student_user, self.unassigned_student = self._add_student(
            "Unassigned Student",
            "unassigned@rajalakshmi.edu.in",
        )

        self.submission = StudentSubmission(
            student_id=self.submitted_student.id,
            mentor_id=self.mentor.id,
            submission_date=date(2026, 11, 23),
            title="Monday work",
            description="Completed work details",
            proof_filename="work.pdf",
            proof_storage_name="work-proof.pdf",
            attempt_number=1,
            status="SUBMITTED",
            submitted_at=datetime(2026, 11, 23, 12, tzinfo=timezone.utc)
            .replace(tzinfo=None),
        )
        self.db.add(self.submission)
        self.db.flush()
        self.db.add(
            StudentSubmissionAttempt(
                submission_id=self.submission.id,
                attempt_number=1,
                title=self.submission.title,
                description=self.submission.description,
                proof_filename=self.submission.proof_filename,
                proof_storage_name=self.submission.proof_storage_name,
                submitted_at=self.submission.submitted_at,
                status="SUBMITTED",
            )
        )
        self.db.commit()

        app = FastAPI()
        app.include_router(mentor_router, prefix="/api/v1")
        app.include_router(notification_router, prefix="/api/v1")

        def override_db():
            with Session(self.engine) as db:
                yield db

        app.dependency_overrides[get_db] = override_db
        self.client = TestClient(app)
        self.client.cookies.set(
            "access_token",
            self._token(self.mentor_user.id),
        )
        self.student_client = TestClient(app)
        self.student_client.cookies.set(
            "access_token",
            self._token(self.submitted_student_user.id),
        )
        self.other_mentor_client = TestClient(app)
        self.other_mentor_client.cookies.set(
            "access_token",
            self._token(self.other_mentor_user.id),
        )

        self.temp_upload_directory = tempfile.TemporaryDirectory()
        self.original_student_upload_directory = student_service.UPLOAD_DIRECTORY
        self.original_mentor_upload_directory = mentor_service.UPLOAD_DIRECTORY
        temp_path = Path(self.temp_upload_directory.name)
        student_service.UPLOAD_DIRECTORY = temp_path
        mentor_service.UPLOAD_DIRECTORY = temp_path
        (temp_path / "work-proof.pdf").write_bytes(b"%PDF-1.4 test")

        self.current_day_patcher = patch.object(
            student_service,
            "_current_local_date",
            return_value=date(2026, 11, 25),
        )
        self.current_day_patcher.start()
        self.mentor_current_day_patcher = patch.object(
            mentor_service,
            "_current_local_date",
            return_value=date(2026, 11, 25),
        )
        self.mentor_current_day_patcher.start()

    def tearDown(self):
        self.current_day_patcher.stop()
        self.mentor_current_day_patcher.stop()
        self.client.close()
        self.student_client.close()
        self.other_mentor_client.close()
        student_service.UPLOAD_DIRECTORY = self.original_student_upload_directory
        mentor_service.UPLOAD_DIRECTORY = self.original_mentor_upload_directory
        self.temp_upload_directory.cleanup()
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def _add_mentor(self, name: str, email: str) -> tuple[User, Mentor]:
        user = User(
            name=name,
            email=email,
            password_hash="unused",
            role="mentor",
        )
        self.db.add(user)
        self.db.flush()
        mentor = Mentor(user_id=user.id, designation="Professor")
        self.db.add(mentor)
        self.db.flush()
        return user, mentor

    def _add_student(
        self,
        name: str,
        email: str,
        mentor: Mentor | None = None,
    ) -> tuple[User, Student]:
        user = User(
            name=name,
            email=email,
            password_hash="unused",
            role="student",
        )
        self.db.add(user)
        self.db.flush()
        student = Student(
            user_id=user.id,
            department="Computer Science",
            year=3,
        )
        self.db.add(student)
        self.db.flush()
        if mentor:
            assigned_at = datetime(2026, 11, 1)
            self.db.add(
                StudentMentor(
                    student_id=student.id,
                    mentor_id=mentor.id,
                    assigned_at=assigned_at,
                )
            )
            self.db.add(
                StudentMentorHistory(
                    student_id=student.id,
                    mentor_id=mentor.id,
                    mentor_email=mentor.user.email,
                    assigned_at=assigned_at,
                )
            )
        return user, student

    @staticmethod
    def _token(user_id: int) -> str:
        return jwt.encode(
            {
                "sub": str(user_id),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            },
            settings.SECRET_KEY,
            algorithm=settings.ALGORITHM,
        )

    def test_dashboard_and_day_filters_report_submitted_and_missing_students(self):
        dashboard = self.client.get(
            "/api/v1/mentor/dashboard?week_start=2026-11-23"
        )

        self.assertEqual(dashboard.status_code, 200)
        data = dashboard.json()["data"]
        self.assertEqual(data["total_students"], 2)
        self.assertEqual(len(data["days"]), 3)
        self.assertEqual(data["days"][0]["day_of_week"], "Monday")
        self.assertEqual(data["days"][0]["submitted_count"], 1)
        self.assertEqual(data["days"][0]["missing_count"], 1)

        submitted = self.client.get(
            "/api/v1/mentor/days/2026-11-23/students?status=submitted"
        )
        missing = self.client.get(
            "/api/v1/mentor/days/2026-11-23/students?status=missing"
        )

        self.assertEqual(submitted.status_code, 200)
        submitted_item = submitted.json()["data"][0]
        self.assertEqual(submitted_item["student_id"], self.submitted_student.id)
        self.assertIn(
            f"/api/v1/mentor/submissions/{self.submission.id}/proof",
            submitted_item["submission"]["proof_url"],
        )
        self.assertEqual(missing.status_code, 200)
        self.assertEqual(
            missing.json()["data"][0]["student_id"],
            self.missing_student.id,
        )
        self.assertIsNone(missing.json()["data"][0]["submission"])

    def test_mentor_can_view_assigned_student_history_and_download_proof(self):
        dashboard = self.client.get(
            f"/api/v1/mentor/students/{self.submitted_student.id}/dashboard"
        )
        history = self.client.get(
            f"/api/v1/mentor/students/{self.submitted_student.id}/history"
            "?year=2026&week=48"
        )
        proof = self.client.get(
            f"/api/v1/mentor/submissions/{self.submission.id}/proof"
        )

        self.assertEqual(dashboard.status_code, 200)
        dashboard_submission = next(
            day["submission"]
            for day in dashboard.json()["data"]["current_week"]["days"]
            if day["submission"]
        )
        self.assertEqual(
            dashboard_submission["proof_url"],
            f"/api/v1/mentor/submissions/{self.submission.id}/proof",
        )
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.json()["data"]["completed_days"], 1)
        self.assertEqual(proof.status_code, 200)
        self.assertEqual(proof.content, b"%PDF-1.4 test")

    def test_mentor_cannot_access_another_mentors_student_or_proof(self):
        response = self.client.get(
            f"/api/v1/mentor/students/{self.other_student.id}/dashboard"
        )
        other_mentor_proof = self.other_mentor_client.get(
            f"/api/v1/mentor/submissions/{self.submission.id}/proof"
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(other_mentor_proof.status_code, 404)

    def test_non_mentor_cannot_access_mentor_routes(self):
        response = self.student_client.get("/api/v1/mentor/dashboard")

        self.assertEqual(response.status_code, 403)

    def test_only_one_mentor_can_assign_a_student_and_history_is_preserved(self):
        assigned = self.client.post(
            "/api/v1/mentor/students",
            json={"email": self.unassigned_student_user.email},
        )
        duplicate = self.other_mentor_client.post(
            "/api/v1/mentor/students",
            json={"email": self.unassigned_student_user.email},
        )

        self.assertEqual(assigned.status_code, 201)
        self.assertEqual(duplicate.status_code, 409)

        reassigned = self.client.post(
            f"/api/v1/mentor/students/{self.unassigned_student.id}/reassign",
            json={"mentor_email": self.other_mentor_user.email},
        )
        self.assertEqual(reassigned.status_code, 200)
        self.assertEqual(
            reassigned.json()["data"]["mentor_id"],
            self.other_mentor.id,
        )

        history = self.other_mentor_client.get(
            f"/api/v1/mentor/students/{self.unassigned_student.id}/assignment-history"
        )
        self.assertEqual(history.status_code, 200)
        self.assertEqual(len(history.json()["data"]), 2)
        self.assertIsNone(history.json()["data"][0]["unassigned_at"])
        self.assertIsNotNone(history.json()["data"][1]["unassigned_at"])

    def test_rejection_with_resubmission_sets_deadline_and_notifies_student(self):
        response = self.client.patch(
            f"/api/v1/mentor/submissions/{self.submission.id}/review",
            json={
                "decision": "REJECTED",
                "feedback": "Please make the proof clearer.",
                "allow_resubmission": True,
            },
        )

        self.assertEqual(response.status_code, 200)
        result = response.json()["data"]
        self.assertEqual(result["status"], "REVISION_REQUIRED")
        self.assertTrue(result["allow_resubmission"])
        deadline = datetime.fromisoformat(result["resubmit_until"])
        self.assertGreater(deadline, datetime.now(timezone.utc))

        dashboard = self.student_client.get("/api/v1/notifications?unread_only=true")
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(len(dashboard.json()["data"]), 1)
        notification_id = dashboard.json()["data"][0]["id"]

        marked = self.student_client.patch(
            f"/api/v1/notifications/{notification_id}/read"
        )
        self.assertEqual(marked.status_code, 200)

        with Session(self.engine) as db:
            submission = db.get(StudentSubmission, self.submission.id)
            attempt = (
                db.query(StudentSubmissionAttempt)
                .filter_by(
                    submission_id=self.submission.id,
                    attempt_number=1,
                )
                .one()
            )
            self.assertEqual(submission.status, "REVISION_REQUIRED")
            self.assertEqual(attempt.status, "REVISION_REQUIRED")
            self.assertEqual(
                db.query(Notification)
                .filter_by(recipient_user_id=self.submitted_student_user.id)
                .count(),
                1,
            )

    def test_rejected_review_requires_feedback(self):
        response = self.client.patch(
            f"/api/v1/mentor/submissions/{self.submission.id}/review",
            json={"decision": "REJECTED"},
        )

        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
