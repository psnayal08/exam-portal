from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.permissions import IsAdmin, IsStudent, IsTeacherOrAdmin
from .models import Choice, Exam, Question
from .serializers import (
    ExamSerializer,
    QuestionSerializer,
    StudentExamSerializer,
    StudentQuestionSerializer,
)


class ExamViewSet(viewsets.ModelViewSet):
    """Teacher/admin exam authoring CRUD, plus student-facing list actions."""

    serializer_class = ExamSerializer

    def get_permissions(self):
        if self.action in ("available", "questions_for_student"):
            return [IsStudent()]
        if self.action == "destroy":
            return [IsAdmin()]
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return Exam.objects.none()
        if user.role == "admin":
            return Exam.objects.all()
        if user.role == "teacher":
            return Exam.objects.filter(owner=user)
        return Exam.objects.filter(is_published=True)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    # ---- nested question authoring ----
    @action(detail=True, methods=["get", "post"])
    def questions(self, request, pk=None):
        exam = self.get_object()
        if request.method == "GET":
            return Response(QuestionSerializer(exam.questions.all(), many=True).data)
        serializer = QuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(exam=exam)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    # ---- student endpoints ----
    @action(detail=False, methods=["get"], url_path="available")
    def available(self, request):
        now = timezone.now()
        qs = Exam.objects.filter(is_published=True).filter(
            Q(start_at__isnull=True) | Q(start_at__lte=now)
        ).filter(Q(end_at__isnull=True) | Q(end_at__gte=now))
        return Response(StudentExamSerializer(qs, many=True).data)

    @action(detail=True, methods=["get"], url_path="student-questions")
    def questions_for_student(self, request, pk=None):
        exam = Exam.objects.filter(pk=pk, is_published=True).first()
        if not exam:
            return Response({"detail": "Exam not available."}, status=404)
        questions = list(exam.questions.all())
        return Response(StudentQuestionSerializer(questions, many=True).data)


class QuestionViewSet(viewsets.ModelViewSet):
    """Direct CRUD on individual questions (used by the editor)."""

    serializer_class = QuestionSerializer
    permission_classes = [IsTeacherOrAdmin]

    def get_queryset(self):
        user = self.request.user
        qs = Question.objects.select_related("exam").prefetch_related("choices")
        if user.role == "admin":
            return qs
        return qs.filter(exam__owner=user)
