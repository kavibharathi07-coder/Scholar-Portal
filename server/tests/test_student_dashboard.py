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

from app.core.config import settings
from app.api.v1.endpoints.student_dashboard import (
    MAX_SUBMISSION_FILE_BYTES,
    router,
)
from app.db.session import Base, get_db
from app.models.User import User
from app.models.mentor import Mentor
from app.models.student import Student
from app.models.student_mentor import StudentMentor
from app.models.student_submission import (
    StudentDayExtension,
    StudentSubmission,
    StudentSubmissionAttempt,
)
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
        self.current_day_patcher = patch.object(
            student_service,
            "_current_local_date",
            return_value=date(2026, 11, 25),
        )
        self.current_day_patcher.start()

    def tearDown(self):
        self.current_day_patcher.stop()
        self.client.close()
        student_service.UPLOAD_DIRECTORY = self.original_upload_directory
        self.temp_upload_directory.cleanup()
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def _add_submission(self, submission_date: date) -> StudentSubmission:
        submission = StudentSubmission(
            student_id=self.student_record.id,
            submission_date=submission_date,
            title=f"Work for {submission_date}",
            description="Completed work",
            proof_filename="proof.pdf",
            proof_storage_name=f"{submission_date}.pdf",
        )
        self.db.add(submission)
        self.db.commit()
        return submission

    def _add_mentor(self) -> Mentor:
        mentor_user = User(
            name="Assigned Mentor",
            email="mentor@rajalakshmi.edu.in",
            password_hash="unused",
            role="mentor",
        )
        self.db.add(mentor_user)
        self.db.flush()
        mentor = Mentor(user_id=mentor_user.id, designation="Professor")
        self.db.add(mentor)
        self.db.commit()
        return mentor

    def test_dashboard_returns_weekdays_through_today_and_progress(self):
        self._add_submission(date(2026, 11, 23))

        response = self.client.get("/api/v1/student/dashboard")
        data = response.json()["data"]
        current_week = data["current_week"]

        self.assertEqual(response.status_code, 200)
        self.assertEqual(current_week["week_start"], "2026-11-23")
        self.assertEqual(current_week["week_end"], "2026-11-27")
        self.assertEqual(current_week["as_of_date"], "2026-11-25")
        self.assertEqual(current_week["progress"]["completed_days"], 1)
        self.assertEqual(current_week["progress"]["elapsed_days"], 3)
        self.assertEqual(
            [day["status"] for day in current_week["days"]],
            ["submitted", "missed", "open"],
        )

    def test_task_progress_and_legacy_routes_are_removed(self):
        tasks = self.client.get("/api/v1/student/tasks")
        progress = self.client.get("/api/v1/student/progress")
        legacy_proof = self.client.get(
            "/api/v1/student/legacy-submissions/1/proof"
        )

        self.assertEqual(tasks.status_code, 404)
        self.assertEqual(progress.status_code, 404)
        self.assertEqual(legacy_proof.status_code, 404)

    def test_profile_remains_available_and_patch_persists_supported_fields(self):
        profile = self.client.get("/api/v1/student/profile")
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.json()["data"]["email"], "student@rajalakshmi.edu.in")

        response = self.client.patch(
            "/api/v1/student/profile",
            json={"name": "Updated Student", "department": "Engineering", "year": 4},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["name"], "Updated Student")
        self.assertEqual(response.json()["data"]["department"], "Engineering")
        self.assertEqual(self.db.get(User, self.user_id).name, "Updated Student")

    def test_daily_submission_is_saved_and_locks_that_date(self):
        payload = {
            "title": "Wednesday progress",
            "description": "Completed the assigned work.",
        }
        files = {"file": ("proof.pdf", b"pdf content", "application/pdf")}

        response = self.client.post(
            "/api/v1/student/submissions",
            data=payload,
            files=files,
        )

        self.assertEqual(response.status_code, 201)
        data = response.json()["data"]
        self.assertEqual(data["submission_date"], "2026-11-25")
        self.assertEqual(data["title"], payload["title"])
        self.assertEqual(data["proof_filename"], "proof.pdf")
        self.assertEqual(len(list(Path(self.temp_upload_directory.name).iterdir())), 1)

        duplicate = self.client.post(
            "/api/v1/student/submissions",
            data=payload,
            files=files,
        )
        self.assertEqual(duplicate.status_code, 409)

        dashboard = self.client.get("/api/v1/student/dashboard").json()["data"]
        self.assertEqual(dashboard["current_week"]["days"][2]["status"], "submitted")

    def test_daily_submission_records_the_current_mentor(self):
        mentor = self._add_mentor()
        self.db.add(
            StudentMentor(
                student_id=self.student_record.id,
                mentor_id=mentor.id,
            )
        )
        self.db.commit()

        response = self.client.post(
            "/api/v1/student/submissions",
            data={"title": "Wednesday work", "description": "Work details"},
            files={"file": ("proof.pdf", b"pdf content", "application/pdf")},
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["data"]["mentor"], "Assigned Mentor")

    def test_past_submission_requires_and_accepts_mentor_extension(self):
        payload = {
            "title": "Monday progress",
            "description": "Completed the extended work.",
            "submission_date": "2026-11-24",
        }
        files = {"file": ("proof.pdf", b"pdf content", "application/pdf")}

        rejected = self.client.post(
            "/api/v1/student/submissions",
            data=payload,
            files=files,
        )
        self.assertEqual(rejected.status_code, 409)

        mentor = self._add_mentor()
        self.db.add(
            StudentDayExtension(
                student_id=self.student_record.id,
                submission_date=date(2026, 11, 24),
                deadline_at=(
                    datetime.now(timezone.utc) + timedelta(hours=24)
                ).replace(tzinfo=None),
                granted_by=mentor.id,
                reason="One-day extension",
            )
        )
        self.db.commit()

        dashboard = self.client.get("/api/v1/student/dashboard")
        extended_day = next(
            day
            for day in dashboard.json()["data"]["current_week"]["days"]
            if day["date"] == "2026-11-24"
        )
        self.assertEqual(extended_day["status"], "open")
        self.assertTrue(extended_day["can_submit"])
        self.assertIsNotNone(extended_day["deadline"])

        accepted = self.client.post(
            "/api/v1/student/submissions",
            data=payload,
            files=files,
        )

        self.assertEqual(accepted.status_code, 201)
        self.assertEqual(
            accepted.json()["data"]["submission_date"],
            "2026-11-24",
        )
        self.assertEqual(accepted.json()["data"]["attempt_number"], 1)

    def test_resubmission_requires_active_mentor_request_and_keeps_attempts(self):
        submission = self._add_submission(date(2026, 11, 24))
        original_proof = (
            Path(self.temp_upload_directory.name) / "2026-11-24.pdf"
        )
        original_proof.write_bytes(b"original pdf")
        submission.status = "REVISION_REQUIRED"
        submission.review_feedback = "Please correct the proof."
        submission.resubmit_until = (
            datetime.now(timezone.utc) + timedelta(hours=24)
        ).replace(tzinfo=None)
        self.db.add(
            StudentSubmissionAttempt(
                submission_id=submission.id,
                attempt_number=1,
                title=submission.title,
                description=submission.description,
                proof_filename=submission.proof_filename,
                proof_storage_name=submission.proof_storage_name,
                submitted_at=submission.submitted_at,
                status="REVISION_REQUIRED",
                review_feedback=submission.review_feedback,
                resubmit_until=submission.resubmit_until,
            )
        )
        self.db.commit()

        response = self.client.post(
            f"/api/v1/student/submissions/{submission.id}/resubmissions",
            data={
                "title": "Corrected Monday work",
                "description": "Updated proof attached.",
            },
            files={"file": ("corrected.pdf", b"updated pdf", "application/pdf")},
        )

        self.assertEqual(response.status_code, 201)
        data = response.json()["data"]
        self.assertEqual(data["submission_date"], "2026-11-24")
        self.assertEqual(data["attempt_number"], 2)
        self.assertEqual(data["status"], "SUBMITTED")
        self.assertIsNone(data["review_feedback"])

        self.db.expire_all()
        attempts = (
            self.db.query(StudentSubmissionAttempt)
            .filter(
                StudentSubmissionAttempt.submission_id == submission.id
            )
            .order_by(StudentSubmissionAttempt.attempt_number)
            .all()
        )
        self.assertEqual([attempt.attempt_number for attempt in attempts], [1, 2])
        self.assertEqual(attempts[0].status, "REVISION_REQUIRED")
        self.assertEqual(attempts[1].proof_filename, "corrected.pdf")
        old_proof = self.client.get(
            f"/api/v1/student/submissions/{submission.id}/proof"
            "?attempt_number=1"
        )
        latest_proof = self.client.get(
            f"/api/v1/student/submissions/{submission.id}/proof"
        )
        self.assertEqual(old_proof.content, b"original pdf")
        self.assertEqual(latest_proof.content, b"updated pdf")

    def test_expired_day_extension_does_not_reopen_submission(self):
        mentor = self._add_mentor()
        self.db.add(
            StudentDayExtension(
                student_id=self.student_record.id,
                submission_date=date(2026, 11, 24),
                deadline_at=(
                    datetime.now(timezone.utc) - timedelta(seconds=1)
                ).replace(tzinfo=None),
                granted_by=mentor.id,
            )
        )
        self.db.commit()

        dashboard = self.client.get("/api/v1/student/dashboard")
        extended_date = next(
            day
            for day in dashboard.json()["data"]["current_week"]["days"]
            if day["date"] == "2026-11-24"
        )
        rejected = self.client.post(
            "/api/v1/student/submissions",
            data={
                "title": "Late work",
                "description": "The extension has expired.",
                "submission_date": "2026-11-24",
            },
            files={"file": ("late.pdf", b"pdf content", "application/pdf")},
        )

        self.assertEqual(extended_date["status"], "missed")
        self.assertFalse(extended_date["can_submit"])
        self.assertEqual(rejected.status_code, 409)

    def test_expired_resubmission_window_is_rejected(self):
        submission = self._add_submission(date(2026, 11, 24))
        submission.status = "REVISION_REQUIRED"
        submission.resubmit_until = (
            datetime.now(timezone.utc) - timedelta(seconds=1)
        ).replace(tzinfo=None)
        self.db.commit()

        response = self.client.post(
            f"/api/v1/student/submissions/{submission.id}/resubmissions",
            data={
                "title": "Late correction",
                "description": "This should be rejected.",
            },
            files={"file": ("late.pdf", b"pdf content", "application/pdf")},
        )

        self.assertEqual(response.status_code, 409)

    def test_dashboard_exposes_revision_state_feedback_and_deadline(self):
        submission = self._add_submission(date(2026, 11, 24))
        submission.status = "REVISION_REQUIRED"
        submission.review_feedback = "Please include the missing page."
        submission.resubmit_until = (
            datetime.now(timezone.utc) + timedelta(hours=24)
        ).replace(tzinfo=None)
        self.db.commit()

        response = self.client.get("/api/v1/student/dashboard")
        days = response.json()["data"]["current_week"]["days"]
        monday_or_tuesday = next(
            day for day in days if day["date"] == "2026-11-24"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(monday_or_tuesday["status"], "resubmission_open")
        self.assertTrue(monday_or_tuesday["can_resubmit"])
        self.assertEqual(
            monday_or_tuesday["review_feedback"],
            "Please include the missing page.",
        )
        self.assertIsNotNone(monday_or_tuesday["deadline"])
        self.assertEqual(
            response.json()["data"]["current_week"]["progress"]["completed_days"],
            0,
        )

    def test_history_returns_week_summary_filtered_by_month_year_and_week(self):
        self._add_submission(date(2026, 11, 23))
        self._add_submission(date(2026, 11, 24))
        with patch.object(
            student_service,
            "_current_local_date",
            return_value=date(2026, 11, 29),
        ):
            history = self.client.get(
                "/api/v1/student/history?year=2026&month=11"
            )
            one_week = self.client.get(
                "/api/v1/student/history?year=2026&month=11&week=48"
            )
            unavailable_week = self.client.get(
                "/api/v1/student/history?year=2026&month=11&week=47"
            )

        self.assertEqual(history.status_code, 200)
        data = history.json()["data"]
        self.assertEqual(data["year"], 2026)
        self.assertEqual(data["month"], 11)
        self.assertEqual(len(data["weeks"]), 1)
        self.assertEqual(
            data["weeks"][0],
            {
                "week": 48,
                "week_start": "2026-11-23",
                "week_end": "2026-11-27",
                "assigned_days": 5,
                "completed_days": 2,
                "missed_days": 3,
            },
        )
        self.assertEqual(one_week.status_code, 200)
        self.assertEqual(len(one_week.json()["data"]["weeks"]), 1)
        self.assertEqual(unavailable_week.status_code, 404)
        self.assertEqual(
            unavailable_week.json()["detail"],
            "History is not available for the requested period.",
        )

    def test_history_excludes_current_incomplete_week_and_returns_unavailable(self):
        self._add_submission(date(2026, 11, 23))

        response = self.client.get(
            "/api/v1/student/history?year=2026&month=11&week=48"
        )

        self.assertEqual(response.status_code, 404)

    def test_history_requires_month_and_year(self):
        response = self.client.get("/api/v1/student/history")

        self.assertEqual(response.status_code, 422)

    def test_proof_download_returns_pdf_and_enforces_ownership(self):
        submission = self._add_submission(date(2026, 11, 23))
        proof_path = Path(self.temp_upload_directory.name) / "2026-11-23.pdf"
        proof_path.write_bytes(b"pdf proof")

        response = self.client.get(
            f"/api/v1/student/submissions/{submission.id}/proof"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b"pdf proof")
        self.assertIn("application/pdf", response.headers["content-type"])

        other_user = User(
            name="Other Student",
            email="other@rajalakshmi.edu.in",
            password_hash="unused",
            role="student",
        )
        self.db.add(other_user)
        self.db.flush()
        other_student = Student(
            user_id=other_user.id,
            department="Engineering",
            year=2,
        )
        self.db.add(other_student)
        self.db.flush()
        other_submission = StudentSubmission(
            student_id=other_student.id,
            submission_date=date(2026, 11, 24),
            title="Other work",
            description="Other student's work",
            proof_filename="other.pdf",
            proof_storage_name="other.pdf",
        )
        self.db.add(other_submission)
        self.db.commit()

        another_students_proof = self.client.get(
            f"/api/v1/student/submissions/{other_submission.id}/proof"
        )
        self.assertEqual(another_students_proof.status_code, 404)

    def test_submission_rejects_non_pdf_and_oversized_proofs(self):
        non_pdf = self.client.post(
            "/api/v1/student/submissions",
            data={"title": "Work", "description": "Details"},
            files={"file": ("proof.txt", b"content", "text/plain")},
        )
        oversized = self.client.post(
            "/api/v1/student/submissions",
            data={"title": "Work", "description": "Details"},
            files={
                "file": (
                    "proof.pdf",
                    b"x" * (MAX_SUBMISSION_FILE_BYTES + 1),
                    "application/pdf",
                )
            },
        )

        self.assertEqual(non_pdf.status_code, 400)
        self.assertEqual(oversized.status_code, 413)

    def test_weekend_submissions_are_closed(self):
        with patch.object(
            student_service,
            "_current_local_date",
            return_value=date(2026, 11, 28),
        ):
            response = self.client.post(
                "/api/v1/student/submissions",
                data={"title": "Work", "description": "Details"},
                files={"file": ("proof.pdf", b"content", "application/pdf")},
            )

        self.assertEqual(response.status_code, 409)

    def test_student_dashboard_requires_authenticated_cookie(self):
        self.client.cookies.clear()

        response = self.client.get("/api/v1/student/dashboard")

        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
