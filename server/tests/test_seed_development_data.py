import tempfile
import unittest
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.session import Base
from app.db.seed_development_data import (
    MENTOR_ACCOUNTS,
    START_DATE,
    STUDENT_EMAILS,
    seed_development_database,
)
from app.models.User import User
from app.models.mentor import Mentor
from app.models.student import Student
from app.models.student_mentor import StudentMentor
from app.models.student_submission import (
    StudentSubmission,
    StudentSubmissionAttempt,
)


class DevelopmentSeedTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.temp_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_directory.name)
        self.proof_file = self.root / "weekly-report.pdf"
        self.proof_file.write_bytes(b"%PDF-1.4\nDevelopment test proof\n")
        self.upload_directory = self.root / "uploads"
        self.patches = (
            patch(
                "app.db.seed_development_data.settings.ENVIRONMENT",
                "development",
            ),
            patch(
                "app.db.seed_development_data.UPLOAD_DIRECTORY",
                self.upload_directory,
            ),
        )
        for patcher in self.patches:
            patcher.start()

    def tearDown(self):
        for patcher in reversed(self.patches):
            patcher.stop()
        self.engine.dispose()
        self.temp_directory.cleanup()

    def seed(self):
        return seed_development_database(
            self.engine,
            proof_file=self.proof_file,
            today=date(2026, 12, 1),
        )

    def test_seed_creates_accounts_assignments_and_varied_weekday_submissions(self):
        summary = self.seed()

        with Session(self.engine) as db:
            users = db.scalars(select(User)).all()
            students = db.scalars(select(Student)).all()
            mentors = db.scalars(select(Mentor)).all()
            assignments = db.scalars(select(StudentMentor)).all()
            submissions = db.scalars(select(StudentSubmission)).all()
            attempts = db.scalars(select(StudentSubmissionAttempt)).all()

            self.assertEqual(len(users), 11)
            self.assertEqual(len(students), 9)
            self.assertEqual(len(mentors), 2)
            self.assertEqual(len(assignments), 9)
            self.assertEqual(len(submissions), summary["weekly_submissions_created"])
            self.assertEqual(len(attempts), len(submissions))
            self.assertEqual(
                {student.department for student in students},
                {"CSE"},
            )
            self.assertEqual({student.year for student in students}, {2})

            for email in STUDENT_EMAILS:
                user = db.scalar(select(User).where(User.email == email))
                self.assertEqual(user.role, "student")
                self.assertTrue(
                    user.check_password(email.split("@", 1)[0])
                )
                self.assertTrue(user.password_hash.startswith("$2"))

            for name, email, password in MENTOR_ACCOUNTS:
                user = db.scalar(select(User).where(User.email == email))
                self.assertEqual(user.name, name)
                self.assertEqual(user.role, "mentor")
                self.assertTrue(user.check_password(password))

            by_student_week = Counter()
            statuses = set()
            reviewer_ids = set()
            for submission in submissions:
                self.assertGreaterEqual(submission.submission_date, START_DATE)
                self.assertLessEqual(
                    submission.submission_date,
                    date(2026, 12, 1),
                )
                self.assertLess(submission.submission_date.weekday(), 5)
                week = submission.submission_date - timedelta(
                    days=submission.submission_date.weekday()
                )
                by_student_week[(submission.student_id, week)] += 1
                statuses.add(submission.status)

                attempt = db.scalar(
                    select(StudentSubmissionAttempt).where(
                        StudentSubmissionAttempt.submission_id
                        == submission.id
                    )
                )
                self.assertEqual(attempt.status, submission.status)
                self.assertTrue(
                    (self.upload_directory / submission.proof_storage_name).is_file()
                )
                if submission.status == "SUBMITTED":
                    self.assertIsNone(submission.reviewed_by)
                    self.assertIsNone(submission.reviewed_at)
                    self.assertIsNone(submission.review_feedback)
                else:
                    self.assertIsNotNone(submission.reviewed_by)
                    self.assertGreater(
                        submission.reviewed_at,
                        submission.submitted_at,
                    )
                    reviewer_ids.add(submission.reviewed_by)
                if submission.status == "REVISION_REQUIRED":
                    self.assertTrue(submission.review_feedback)

            self.assertEqual(
                statuses,
                {"SUBMITTED", "APPROVED", "REVISION_REQUIRED"},
            )
            self.assertEqual(reviewer_ids, {mentor.id for mentor in mentors})
            self.assertEqual(
                len(by_student_week),
                summary["weekly_student_pairs_expected"],
            )

    def test_seed_is_idempotent_and_does_not_replace_existing_user_data(self):
        first_summary = self.seed()
        with Session(self.engine) as db:
            user = db.scalar(
                select(User).where(User.email == STUDENT_EMAILS[0])
            )
            user.name = "Existing Display Name"
            db.commit()
            original_hash = user.password_hash

        second_summary = self.seed()

        with Session(self.engine) as db:
            user = db.scalar(
                select(User).where(User.email == STUDENT_EMAILS[0])
            )
            self.assertEqual(user.name, "Existing Display Name")
            self.assertEqual(user.password_hash, original_hash)
            self.assertEqual(
                db.scalar(select(func.count()).select_from(StudentSubmission)),
                first_summary["weekly_submissions_created"],
            )

        self.assertEqual(second_summary["student_accounts_created"], 0)
        self.assertEqual(second_summary["mentor_accounts_created"], 0)
        self.assertEqual(second_summary["assignments_created"], 0)
        self.assertEqual(second_summary["weekly_submissions_created"], 0)
        self.assertEqual(
            second_summary["existing_submissions_skipped"],
            first_summary["weekly_submissions_created"],
        )


if __name__ == "__main__":
    unittest.main()
