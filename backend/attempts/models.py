from django.conf import settings
from django.db import models

from exams.models import Choice, Exam, Question


class ExamAttempt(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In Progress"
        SUBMITTED = "submitted", "Submitted"
        AUTO_SUBMITTED = "auto_submitted", "Auto Submitted"
        GRADED = "graded", "Graded"

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="attempts")
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="attempts"
    )
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.IN_PROGRESS
    )
    score = models.FloatField(default=0)
    integrity_score = models.FloatField(default=100)
    needs_manual_review = models.BooleanField(default=False)
    # The randomly-selected subset of exam questions rendered for this attempt.
    selected_questions = models.ManyToManyField(
        "exams.Question", related_name="rendered_in_attempts", blank=True
    )

    class Meta:
        ordering = ["-started_at"]

    def __str__(self):
        return f"{self.student.email} → {self.exam.title} ({self.status})"

    @property
    def total_marks(self) -> int:
        """Marks for the questions actually rendered to this attempt."""
        chosen = list(self.selected_questions.all())
        if chosen:
            return sum(q.marks for q in chosen)
        return self.exam.total_marks

    @property
    def percentage(self) -> float:
        total = self.total_marks
        return round((self.score / total) * 100, 1) if total else 0.0

    @property
    def passed(self) -> bool:
        threshold = self.exam.pass_threshold
        return self.percentage >= threshold if threshold else True


class Answer(models.Model):
    attempt = models.ForeignKey(
        ExamAttempt, on_delete=models.CASCADE, related_name="answers"
    )
    question = models.ForeignKey(Question, on_delete=models.CASCADE)
    selected_choices = models.ManyToManyField(Choice, blank=True)
    text_answer = models.TextField(blank=True)
    is_correct = models.BooleanField(null=True, blank=True)
    awarded_marks = models.FloatField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("attempt", "question")

    def __str__(self):
        return f"Answer(attempt={self.attempt_id}, q={self.question_id})"
