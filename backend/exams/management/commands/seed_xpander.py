"""Seed the "Xpander 2.0 | Week 1 Assessment: AI Fluency Foundations" exam.

Creates the 100-question pool; each attempt renders a random 30 in 30 minutes
with a 68% pass threshold. Idempotent: re-running rebuilds the question set.

Usage:  python manage.py seed_xpander
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from exams.models import Choice, Exam, Question
from exams.question_bank import AI_FLUENCY_QUESTIONS

User = get_user_model()

EXAM_TITLE = "Xpander 2.0 | Week 1 Assessment: AI Fluency Foundations"


class Command(BaseCommand):
    help = "Create/refresh the Xpander Week 1 AI Fluency exam (100-question pool)."

    @transaction.atomic
    def handle(self, *args, **options):
        # Validate the bank before touching the DB.
        self._validate(AI_FLUENCY_QUESTIONS)

        owner = (
            User.objects.filter(email="teacher@exam.com").first()
            or User.objects.filter(role="teacher").first()
            or User.objects.filter(role="admin").first()
        )
        if not owner:
            owner = User.objects.create_user(
                email="teacher@exam.com", password="teacher12345",
                name="Tina Teacher", role="teacher",
            )
            self.stdout.write(self.style.SUCCESS("✓ created owner teacher@exam.com / teacher12345"))

        exam, created = Exam.objects.get_or_create(
            title=EXAM_TITLE,
            defaults=dict(
                owner=owner,
                description="Foundations of the AI Fluency 4D framework and the capabilities "
                            "and limitations of transformer-based AI. 30 questions, 30 minutes.",
                duration_minutes=30,
                max_attempts=3,
                questions_per_attempt=30,
                pass_threshold=68,
                shuffle_questions=True,
                is_published=True,
            ),
        )
        if not created:
            # Refresh settings and rebuild the question pool.
            exam.owner = owner
            exam.duration_minutes = 30
            exam.questions_per_attempt = 30
            exam.pass_threshold = 68
            exam.shuffle_questions = True
            exam.is_published = True
            exam.save()
            exam.questions.all().delete()
            self.stdout.write("• existing exam found — rebuilding question pool")

        for i, q in enumerate(AI_FLUENCY_QUESTIONS):
            question = Question.objects.create(
                exam=exam, type=q["type"], text=q["text"],
                explanation=q.get("explanation", ""), marks=1, order=i,
            )
            for j, c in enumerate(q["choices"]):
                Choice.objects.create(
                    question=question, text=c["text"],
                    is_correct=c["is_correct"], order=j,
                )

        self.stdout.write(self.style.SUCCESS(
            f"✓ '{EXAM_TITLE}' ready — {len(AI_FLUENCY_QUESTIONS)} questions in pool, "
            f"30 rendered per attempt, 30 min, pass ≥ 68%."
        ))

    def _validate(self, bank):
        if len(bank) != 100:
            self.stdout.write(self.style.WARNING(
                f"⚠ bank has {len(bank)} questions (expected 100)."
            ))
        for i, q in enumerate(bank):
            correct = [c for c in q["choices"] if c["is_correct"]]
            if not correct:
                raise ValueError(f"Question {i} has no correct choice: {q['text'][:60]}")
            if q["type"] == "mcq_single" and len(correct) != 1:
                raise ValueError(
                    f"Question {i} is mcq_single but has {len(correct)} correct: {q['text'][:60]}"
                )
            if len(q["choices"]) < 2:
                raise ValueError(f"Question {i} has fewer than 2 choices.")
