import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.seed import (
    DEMO_PROOF_STORAGE_NAME,
    MENTOR_EMAIL,
    MENTOR_PASSWORD,
    STUDENT_EMAIL,
    STUDENT_PASSWORD,
    reset_and_seed_database,
)
from app.models.User import User
from app.models.mentor import Mentor
from app.models.student import Student
from app.models.student_mentor import StudentMentor
from app.models.student_submission import (
    StudentSubmission,
    StudentSubmissionAttempt,
)
from app.services.student_service import _current_local_date


class DatabaseSeedTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        self.temp_directory = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.engine.dispose()
        self.temp_directory.cleanup()

    def test_seed_recreates_accounts_history_assignment_and_pdf(self):
        proof_directory = Path(self.temp_directory.name)
        with patch("app.db.seed.UPLOAD_DIRECTORY", proof_directory):
            reset_and_seed_database(self.engine)

        with Session(self.engine) as db:
            student_user = db.scalar(
                select(User).where(User.email == STUDENT_EMAIL)
            )
            mentor_user = db.scalar(
                select(User).where(User.email == MENTOR_EMAIL)
            )
            student = db.scalar(select(Student))
            mentor = db.scalar(select(Mentor))
            submissions = db.scalars(select(StudentSubmission)).all()
            assignment = db.scalar(select(StudentMentor))

            self.assertIsNotNone(student_user)
            self.assertIsNotNone(mentor_user)
            self.assertTrue(student_user.check_password(STUDENT_PASSWORD))
            self.assertTrue(mentor_user.check_password(MENTOR_PASSWORD))
            self.assertEqual(assignment.student_id, student.id)
            self.assertEqual(assignment.mentor_id, mentor.id)
            self.assertGreaterEqual(len(submissions), 20)
            self.assertTrue(
                all(
                    submission.proof_storage_name == DEMO_PROOF_STORAGE_NAME
                    for submission in submissions
                )
            )
            self.assertNotIn(
                _current_local_date(),
                {submission.submission_date for submission in submissions},
            )

        proof_file = proof_directory / DEMO_PROOF_STORAGE_NAME
        self.assertTrue(proof_file.is_file())
        self.assertTrue(proof_file.read_bytes().startswith(b"%PDF-1.4"))

    def test_seed_can_be_run_again_without_preserving_previous_rows(self):
        with patch(
            "app.db.seed.UPLOAD_DIRECTORY",
            Path(self.temp_directory.name),
        ):
            reset_and_seed_database(self.engine)
            with Session(self.engine) as db:
                db.add(
                    User(
                        name="Extra User",
                        email="extra@rajalakshmi.edu.in",
                        password_hash="unused",
                        role="student",
                    )
                )
                db.commit()

            reset_and_seed_database(self.engine)

        with Session(self.engine) as db:
            users = db.scalars(select(User)).all()
            self.assertEqual(
                {user.email for user in users},
                {STUDENT_EMAIL, MENTOR_EMAIL},
            )

    def test_optional_demo_resubmission_is_seeded_for_frontend_testing(self):
        proof_directory = Path(self.temp_directory.name)
        with (
            patch("app.db.seed.UPLOAD_DIRECTORY", proof_directory),
            patch("app.db.seed.settings.DEMO_RESUBMISSION_ENABLED", True),
        ):
            reset_and_seed_database(self.engine)

        with Session(self.engine) as db:
            submission = db.scalar(
                select(StudentSubmission).where(
                    StudentSubmission.submission_date == _current_local_date()
                )
            )
            self.assertIsNotNone(submission)
            self.assertEqual(submission.status, "REVISION_REQUIRED")
            self.assertEqual(
                submission.review_feedback,
                "Demo feedback: please upload the proof again.",
            )
            self.assertIsNotNone(submission.resubmit_until)
            self.assertEqual(submission.attempt_number, 1)

            attempt = db.scalar(
                select(StudentSubmissionAttempt).where(
                    StudentSubmissionAttempt.submission_id == submission.id
                )
            )
            self.assertIsNotNone(attempt)
            self.assertEqual(attempt.status, "REVISION_REQUIRED")


if __name__ == "__main__":
    unittest.main()
