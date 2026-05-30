from __future__ import annotations

import random

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsStudent, IsTeacherOrAdmin
from exams.models import Choice, Exam, Question
from exams.serializers import StudentQuestionSerializer
from .models import Answer, ExamAttempt
from .serializers import (
    AttemptResultSerializer,
    ExamAttemptSerializer,
)
from .services import grade_attempt


class StartAttemptView(APIView):
    """Student starts (or resumes) an attempt for a published exam."""

    permission_classes = [IsStudent]

    def post(self, request):
        exam_id = request.data.get("exam")
        exam = get_object_or_404(Exam, pk=exam_id, is_published=True)

        # Resume an in-progress attempt if one exists.
        existing = ExamAttempt.objects.filter(
            exam=exam, student=request.user, status=ExamAttempt.Status.IN_PROGRESS
        ).first()
        if existing:
            return Response(ExamAttemptSerializer(existing).data)

        # Enforce max attempts.
        used = ExamAttempt.objects.filter(exam=exam, student=request.user).exclude(
            status=ExamAttempt.Status.IN_PROGRESS
        ).count()
        if used >= exam.max_attempts:
            return Response(
                {"detail": "Maximum attempts reached for this exam."},
                status=status.HTTP_403_FORBIDDEN,
            )

        attempt = ExamAttempt.objects.create(exam=exam, student=request.user)

        # Pick the subset of questions to render for this attempt and freeze it.
        question_ids = list(exam.questions.values_list("id", flat=True))
        n = exam.questions_per_attempt or len(question_ids)
        chosen = random.sample(question_ids, min(n, len(question_ids)))
        attempt.selected_questions.set(chosen)

        return Response(
            ExamAttemptSerializer(attempt).data, status=status.HTTP_201_CREATED
        )


class AttemptViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ExamAttemptSerializer

    def get_queryset(self):
        user = self.request.user
        qs = ExamAttempt.objects.select_related("exam", "student")
        if user.role == "student":
            return qs.filter(student=user)
        if user.role == "teacher":
            return qs.filter(exam__owner=user)
        return qs  # admin

    def _owned_attempt(self, pk):
        return get_object_or_404(self.get_queryset(), pk=pk)

    @action(detail=True, methods=["get"], permission_classes=[IsStudent])
    def questions(self, request, pk=None):
        """Return the frozen question subset rendered for this attempt (no answers)."""
        attempt = get_object_or_404(ExamAttempt, pk=pk, student=request.user)
        qs = attempt.selected_questions.all().order_by("order", "id")
        return Response(StudentQuestionSerializer(qs, many=True).data)

    @action(detail=True, methods=["post"], permission_classes=[IsStudent])
    def answer(self, request, pk=None):
        """Autosave a single answer."""
        attempt = get_object_or_404(
            ExamAttempt, pk=pk, student=request.user,
            status=ExamAttempt.Status.IN_PROGRESS,
        )
        question = get_object_or_404(Question, pk=request.data.get("question"), exam=attempt.exam)

        answer, _ = Answer.objects.get_or_create(attempt=attempt, question=question)
        answer.text_answer = request.data.get("text_answer", "") or ""
        answer.save()

        choice_ids = request.data.get("selected_choices", []) or []
        valid_choices = Choice.objects.filter(id__in=choice_ids, question=question)
        answer.selected_choices.set(valid_choices)
        return Response({"status": "saved"})

    @action(detail=True, methods=["post"], permission_classes=[IsStudent])
    def submit(self, request, pk=None):
        attempt = get_object_or_404(
            ExamAttempt, pk=pk, student=request.user,
            status=ExamAttempt.Status.IN_PROGRESS,
        )
        auto = bool(request.data.get("auto_submitted"))
        attempt.submitted_at = timezone.now()
        attempt.status = (
            ExamAttempt.Status.AUTO_SUBMITTED if auto else ExamAttempt.Status.SUBMITTED
        )
        attempt.save(update_fields=["submitted_at", "status"])
        grade_attempt(attempt)
        return Response(AttemptResultSerializer(attempt).data)

    @action(detail=True, methods=["get"])
    def result(self, request, pk=None):
        attempt = self._owned_attempt(pk)
        return Response(AttemptResultSerializer(attempt).data)


class ExamResultsView(APIView):
    """Teacher/admin: all attempts for one exam."""

    permission_classes = [IsTeacherOrAdmin]

    def get(self, request, exam_id):
        exam = get_object_or_404(Exam, pk=exam_id)
        if request.user.role == "teacher" and exam.owner_id != request.user.id:
            return Response({"detail": "Not your exam."}, status=403)
        attempts = ExamAttempt.objects.filter(exam=exam).select_related("student")
        return Response(ExamAttemptSerializer(attempts, many=True).data)


# Statuses that count as a completed attempt for ranking purposes.
_COMPLETED_STATUSES = [
    ExamAttempt.Status.SUBMITTED,
    ExamAttempt.Status.AUTO_SUBMITTED,
    ExamAttempt.Status.GRADED,
]


def _time_taken_seconds(attempt) -> float | None:
    """Wall-clock seconds spent on the attempt, or None if unknown."""
    if attempt.submitted_at and attempt.started_at:
        return (attempt.submitted_at - attempt.started_at).total_seconds()
    return None


def _rank_key(attempt):
    """Sort key — lower is better. Highest marks first, then fastest, then %."""
    taken = _time_taken_seconds(attempt)
    return (
        -attempt.score,
        taken if taken is not None else float("inf"),
        -attempt.percentage,
    )


def _accessible_exams(user):
    """Exams whose leaderboards this user may view, by role."""
    if user.role == "admin":
        return Exam.objects.all()
    if user.role == "teacher":
        return Exam.objects.filter(owner=user)
    return Exam.objects.filter(is_published=True)


class LeaderboardExamsView(APIView):
    """List of exams (id + title) the current user can view leaderboards for.

    Powers the test picker on the per-test leaderboard tab.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        exams = _accessible_exams(request.user).order_by("-created_at")
        return Response(
            [{"id": e.id, "title": e.title} for e in exams]
        )


class OverallLeaderboardView(APIView):
    """Aggregate standings across all accessible exams.

    Each student's best attempt per exam is summed; students are ranked by
    total marks earned (highest = rank 1).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        exams = _accessible_exams(user)
        completed = (
            ExamAttempt.objects.filter(exam__in=exams, status__in=_COMPLETED_STATUSES)
            .select_related("student")
            .prefetch_related("selected_questions")
        )

        # Best attempt per (student, exam): highest score, then fastest.
        best: dict[tuple[int, int], ExamAttempt] = {}
        for attempt in completed:
            key = (attempt.student_id, attempt.exam_id)
            current = best.get(key)
            if current is None or _rank_key(attempt) < _rank_key(current):
                best[key] = attempt

        # Aggregate those best attempts per student.
        agg: dict[int, dict] = {}
        for (student_id, _exam_id), attempt in best.items():
            row = agg.get(student_id)
            if row is None:
                row = {
                    "student": attempt.student,
                    "total_score": 0.0,
                    "total_marks": 0,
                    "tests_taken": 0,
                }
                agg[student_id] = row
            row["total_score"] += attempt.score
            row["total_marks"] += attempt.total_marks
            row["tests_taken"] += 1

        def overall_key(row):
            pct = (row["total_score"] / row["total_marks"]) if row["total_marks"] else 0
            return (-row["total_score"], -pct)

        ranked = sorted(agg.values(), key=overall_key)

        entries = []
        prev_score = None
        rank = 0
        for position, row in enumerate(ranked, start=1):
            # Competition ranking: equal total marks share a rank.
            if row["total_score"] != prev_score:
                rank = position
                prev_score = row["total_score"]
            student = row["student"]
            pct = (
                round(row["total_score"] / row["total_marks"] * 100, 1)
                if row["total_marks"] else 0.0
            )
            entries.append({
                "rank": rank,
                "student_id": student.id,
                "student_name": student.name,
                "student_email": student.email,
                "total_score": row["total_score"],
                "total_marks": row["total_marks"],
                "percentage": pct,
                "tests_taken": row["tests_taken"],
                "is_me": student.id == user.id,
            })

        return Response({
            "scope": user.role,
            "exam_count": len(exams) if isinstance(exams, list) else exams.count(),
            "entry_count": len(entries),
            "entries": entries,
        })


class LeaderboardView(APIView):
    """Ranked best-attempt-per-student standings for one exam.

    Visible to teachers/admins for their own exams and to students for any
    published exam they can take.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, exam_id):
        exam = get_object_or_404(Exam, pk=exam_id)
        user = request.user

        if user.role == "student":
            if not exam.is_published:
                return Response({"detail": "Exam not available."}, status=404)
        elif user.role == "teacher" and exam.owner_id != user.id:
            return Response({"detail": "Not your exam."}, status=403)

        completed = (
            ExamAttempt.objects.filter(exam=exam, status__in=_COMPLETED_STATUSES)
            .select_related("student")
            .prefetch_related("selected_questions")
        )

        # Keep only each student's best (lowest rank key) attempt.
        best: dict[int, ExamAttempt] = {}
        for attempt in completed:
            current = best.get(attempt.student_id)
            if current is None or _rank_key(attempt) < _rank_key(current):
                best[attempt.student_id] = attempt

        ranked = sorted(best.values(), key=_rank_key)

        entries = []
        prev_score = None
        rank = 0
        for position, attempt in enumerate(ranked, start=1):
            # Competition ranking: equal marks share a rank.
            if attempt.score != prev_score:
                rank = position
                prev_score = attempt.score
            entries.append({
                "rank": rank,
                "attempt_id": attempt.id,
                "student_id": attempt.student_id,
                "student_name": attempt.student.name,
                "student_email": attempt.student.email,
                "score": attempt.score,
                "total_marks": attempt.total_marks,
                "percentage": attempt.percentage,
                "passed": attempt.passed,
                "time_taken_seconds": _time_taken_seconds(attempt),
                "submitted_at": attempt.submitted_at,
                "is_me": attempt.student_id == user.id,
            })

        return Response({
            "exam_id": exam.id,
            "exam_title": exam.title,
            "entry_count": len(entries),
            "entries": entries,
        })
