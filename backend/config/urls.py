from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve
from rest_framework.routers import DefaultRouter

from attempts.views import (
    AttemptViewSet,
    ExamResultsView,
    LeaderboardExamsView,
    LeaderboardView,
    OverallLeaderboardView,
    StartAttemptView,
)
from exams.views import ExamViewSet, QuestionViewSet
from proctoring.views import (
    ProctorEventView,
    ProctorReportView,
    SnapshotUploadView,
)

router = DefaultRouter()
router.register(r"exams", ExamViewSet, basename="exam")
router.register(r"questions", QuestionViewSet, basename="question")
router.register(r"attempts", AttemptViewSet, basename="attempt")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    # Explicit API endpoints — must precede the router so e.g. "attempts/start/"
    # is not captured as a detail pk by the attempts viewset.
    path("api/attempts/start/", StartAttemptView.as_view(), name="attempt-start"),
    path("api/exams/<int:exam_id>/results/", ExamResultsView.as_view(), name="exam-results"),
    path("api/leaderboard/", OverallLeaderboardView.as_view(), name="leaderboard-overall"),
    path("api/leaderboard/exams/", LeaderboardExamsView.as_view(), name="leaderboard-exams"),
    path("api/exams/<int:exam_id>/leaderboard/", LeaderboardView.as_view(), name="exam-leaderboard"),
    path("api/proctoring/<int:attempt_id>/event/", ProctorEventView.as_view(), name="proctor-event"),
    path("api/proctoring/<int:attempt_id>/snapshot/", SnapshotUploadView.as_view(), name="proctor-snapshot"),
    path("api/proctoring/<int:attempt_id>/report/", ProctorReportView.as_view(), name="proctor-report"),
    # Router-generated CRUD endpoints.
    path("api/", include(router.urls)),
]

# Serve uploaded media (proctor snapshots). Fine for a single-instance demo;
# use object storage (S3/etc.) for anything durable — Render disks are ephemeral.
urlpatterns += [
    re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT}),
]
