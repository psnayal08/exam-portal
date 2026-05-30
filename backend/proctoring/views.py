from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsStudent, IsTeacherOrAdmin
from attempts.models import ExamAttempt
from .models import ProctorEvent, Snapshot
from .serializers import ProctorEventSerializer, SnapshotSerializer


def _student_attempt(request, attempt_id):
    return get_object_or_404(
        ExamAttempt, pk=attempt_id, student=request.user,
        status=ExamAttempt.Status.IN_PROGRESS,
    )


class ProctorEventView(APIView):
    """Student posts a proctoring event during an in-progress attempt."""

    permission_classes = [IsStudent]

    def post(self, request, attempt_id):
        attempt = _student_attempt(request, attempt_id)
        data = {**request.data, "attempt": attempt.id}
        serializer = ProctorEventSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        serializer.save(attempt=attempt)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class SnapshotUploadView(APIView):
    """Student uploads a webcam snapshot (periodic or event-triggered)."""

    permission_classes = [IsStudent]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, attempt_id):
        attempt = _student_attempt(request, attempt_id)
        serializer = SnapshotSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save(attempt=attempt)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class ProctorReportView(APIView):
    """Teacher/admin: snapshots + event timeline + integrity score for an attempt."""

    permission_classes = [IsTeacherOrAdmin]

    def get(self, request, attempt_id):
        attempt = get_object_or_404(
            ExamAttempt.objects.select_related("exam", "student"), pk=attempt_id
        )
        if request.user.role == "teacher" and attempt.exam.owner_id != request.user.id:
            return Response({"detail": "Not your exam."}, status=403)

        events = ProctorEvent.objects.filter(attempt=attempt)
        snapshots = Snapshot.objects.filter(attempt=attempt)
        return Response({
            "attempt_id": attempt.id,
            "student_name": attempt.student.name,
            "student_email": attempt.student.email,
            "exam_title": attempt.exam.title,
            "integrity_score": attempt.integrity_score,
            "score": attempt.score,
            "status": attempt.status,
            "events": ProctorEventSerializer(events, many=True).data,
            "snapshots": SnapshotSerializer(
                snapshots, many=True, context={"request": request}
            ).data,
        })
