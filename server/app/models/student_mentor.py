from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String

from sqlalchemy.orm import (
    Mapped,
    relationship,
    mapped_column
)

from app.db.session import Base

class StudentMentor(Base):
    __tablename__ = "student_mentor"
    __table_args__ = (
        Index(
            "uq_student_mentor_one_active",
            "student_id",
            unique=True,
        ),
    )

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"),
        primary_key=True
    )

    mentor_id: Mapped[int] = mapped_column(
        ForeignKey("mentors.id", ondelete="CASCADE"),
        primary_key=True
    )

    assigned_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow
    )

    # -------------------------
    # Relationships
    # -------------------------

    student = relationship(
        "Student",
        back_populates="mentors"
    )

    mentor = relationship(
        "Mentor",
        back_populates="students"
    )

    def __repr__(self):
        return (
            f"<StudentMentor Student={self.student_id}, "
            f"Mentor={self.mentor_id}>"
        )


class StudentMentorHistory(Base):
    __tablename__ = "student_mentor_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    mentor_id: Mapped[int | None] = mapped_column(
        ForeignKey("mentors.id", ondelete="SET NULL"),
        nullable=True,
    )
    mentor_email: Mapped[str] = mapped_column(String(120), nullable=False)
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )
    unassigned_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        nullable=True,
    )

    student = relationship("Student")
    mentor = relationship("Mentor")