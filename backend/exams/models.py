from django.conf import settings
from django.db import models


class Exam(models.Model):
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="owned_exams",
    )
    duration_minutes = models.PositiveIntegerField(default=30)
    start_at = models.DateTimeField(null=True, blank=True)
    end_at = models.DateTimeField(null=True, blank=True)
    shuffle_questions = models.BooleanField(default=False)
    max_attempts = models.PositiveIntegerField(default=1)
    questions_per_attempt = models.PositiveIntegerField(
        default=0, help_text="How many questions to render per attempt (0 = all)."
    )
    pass_threshold = models.PositiveIntegerField(
        default=0, help_text="Minimum percentage required to pass (0 = no threshold)."
    )
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title

    @property
    def total_marks(self) -> int:
        return sum(q.marks for q in self.questions.all())


class Question(models.Model):
    class Type(models.TextChoices):
        MCQ_SINGLE = "mcq_single", "Multiple Choice (single answer)"
        MCQ_MULTI = "mcq_multi", "Multiple Choice (multiple answers)"
        TRUE_FALSE = "true_false", "True / False"
        SHORT_ANSWER = "short_answer", "Short Answer"

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="questions")
    type = models.CharField(max_length=20, choices=Type.choices, default=Type.MCQ_SINGLE)
    text = models.TextField()
    explanation = models.TextField(blank=True)
    marks = models.PositiveIntegerField(default=1)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return f"[{self.exam_id}] {self.text[:50]}"

    @property
    def is_objective(self) -> bool:
        return self.type != self.Type.SHORT_ANSWER


class Choice(models.Model):
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="choices")
    text = models.CharField(max_length=500)
    is_correct = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.text[:50]
