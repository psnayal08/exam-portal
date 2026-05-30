"""Seed the database with demo users and a sample exam.

Usage:  python manage.py seed
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from exams.models import Choice, Exam, Question

User = get_user_model()

DEMO_USERS = [
    {"email": "admin@exam.com", "name": "Admin User", "role": "admin", "password": "admin12345", "superuser": True},
    {"email": "teacher@exam.com", "name": "Tina Teacher", "role": "teacher", "password": "teacher12345"},
    {"email": "student@exam.com", "name": "Sam Student", "role": "student", "password": "student12345"},
]


class Command(BaseCommand):
    help = "Create demo users and a sample published exam."

    def handle(self, *args, **options):
        users = {}
        for spec in DEMO_USERS:
            user = User.objects.filter(email=spec["email"]).first()
            if user:
                self.stdout.write(f"• user exists: {spec['email']}")
            else:
                if spec.get("superuser"):
                    user = User.objects.create_superuser(
                        email=spec["email"], password=spec["password"], name=spec["name"]
                    )
                else:
                    user = User.objects.create_user(
                        email=spec["email"], password=spec["password"],
                        name=spec["name"], role=spec["role"],
                    )
                self.stdout.write(self.style.SUCCESS(f"✓ created {spec['role']}: {spec['email']}"))
            users[spec["role"]] = user

        teacher = users["teacher"]
        if Exam.objects.filter(title="Sample Quiz: General Knowledge", owner=teacher).exists():
            self.stdout.write("• sample exam already exists — skipping")
        else:
            self._create_sample_exam(teacher)
            self.stdout.write(self.style.SUCCESS("✓ created sample exam"))

        self.stdout.write("\nDemo logins:")
        for spec in DEMO_USERS:
            self.stdout.write(f"  {spec['role']:8} {spec['email']} / {spec['password']}")

    def _create_sample_exam(self, teacher):
        exam = Exam.objects.create(
            title="Sample Quiz: General Knowledge",
            description="A short demo exam covering all question types.",
            owner=teacher,
            duration_minutes=15,
            max_attempts=2,
            shuffle_questions=False,
            is_published=True,
        )

        # Q1 — single choice
        q1 = Question.objects.create(exam=exam, type="mcq_single", text="What is the capital of France?", marks=2, order=0)
        for text, correct in [("Berlin", False), ("Paris", True), ("Madrid", False), ("Rome", False)]:
            Choice.objects.create(question=q1, text=text, is_correct=correct)

        # Q2 — multiple answers
        q2 = Question.objects.create(exam=exam, type="mcq_multi", text="Which of these are prime numbers?", marks=3, order=1)
        for text, correct in [("2", True), ("3", True), ("4", False), ("9", False)]:
            Choice.objects.create(question=q2, text=text, is_correct=correct)

        # Q3 — true/false
        q3 = Question.objects.create(exam=exam, type="true_false", text="The Earth is flat.", marks=1, order=2)
        Choice.objects.create(question=q3, text="True", is_correct=False)
        Choice.objects.create(question=q3, text="False", is_correct=True)

        # Q4 — short answer (manual review)
        Question.objects.create(
            exam=exam, type="short_answer",
            text="In one sentence, explain what photosynthesis is.", marks=4, order=3,
        )
