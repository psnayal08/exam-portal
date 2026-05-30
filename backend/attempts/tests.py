from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from attempts.models import Answer, ExamAttempt
from attempts.services import grade_attempt
from exams.models import Choice, Exam, Question
from proctoring.models import ProctorEvent

User = get_user_model()


class GradingTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user("t@x.com", "pass12345", name="T", role="teacher")
        self.student = User.objects.create_user("s@x.com", "pass12345", name="S", role="student")
        self.exam = Exam.objects.create(title="E", owner=self.teacher, is_published=True, max_attempts=1)

        # single-answer (2 marks)
        self.q1 = Question.objects.create(exam=self.exam, type="mcq_single", text="q1", marks=2)
        self.c1a = Choice.objects.create(question=self.q1, text="a", is_correct=True)
        self.c1b = Choice.objects.create(question=self.q1, text="b", is_correct=False)

        # multi-answer (3 marks) — needs exact set
        self.q2 = Question.objects.create(exam=self.exam, type="mcq_multi", text="q2", marks=3)
        self.c2a = Choice.objects.create(question=self.q2, text="a", is_correct=True)
        self.c2b = Choice.objects.create(question=self.q2, text="b", is_correct=True)
        self.c2c = Choice.objects.create(question=self.q2, text="c", is_correct=False)

        # short answer (4 marks) — manual review
        self.q3 = Question.objects.create(exam=self.exam, type="short_answer", text="q3", marks=4)

    def _attempt_with(self, single_correct, multi_choices):
        attempt = ExamAttempt.objects.create(exam=self.exam, student=self.student)
        a1 = Answer.objects.create(attempt=attempt, question=self.q1)
        a1.selected_choices.set([self.c1a] if single_correct else [self.c1b])
        a2 = Answer.objects.create(attempt=attempt, question=self.q2)
        a2.selected_choices.set(multi_choices)
        Answer.objects.create(attempt=attempt, question=self.q3, text_answer="some text")
        return attempt

    def test_all_correct_scores_objective_marks(self):
        attempt = self._attempt_with(True, [self.c2a, self.c2b])
        grade_attempt(attempt)
        # 2 (single) + 3 (multi) = 5; short answer ungraded.
        self.assertEqual(attempt.score, 5)
        self.assertTrue(attempt.needs_manual_review)
        self.assertEqual(attempt.status, ExamAttempt.Status.SUBMITTED)

    def test_partial_multi_is_wrong(self):
        # Missing one correct choice → multi is incorrect (exact-set rule).
        attempt = self._attempt_with(True, [self.c2a])
        grade_attempt(attempt)
        self.assertEqual(attempt.score, 2)  # only single correct

    def test_multi_with_wrong_extra_is_wrong(self):
        attempt = self._attempt_with(True, [self.c2a, self.c2b, self.c2c])
        grade_attempt(attempt)
        self.assertEqual(attempt.score, 2)

    def test_integrity_score_penalizes_events(self):
        attempt = self._attempt_with(True, [self.c2a, self.c2b])
        ProctorEvent.objects.create(attempt=attempt, event_type="multiple_faces")  # -10
        ProctorEvent.objects.create(attempt=attempt, event_type="tab_switch")  # -5
        grade_attempt(attempt)
        self.assertEqual(attempt.integrity_score, 85)


class PermissionTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user("t@x.com", "pass12345", name="T", role="teacher")
        self.other = User.objects.create_user("o@x.com", "pass12345", name="O", role="teacher")
        self.student = User.objects.create_user("s@x.com", "pass12345", name="S", role="student")
        self.exam = Exam.objects.create(title="E", owner=self.teacher, is_published=True)

    def test_student_cannot_create_exam(self):
        self.client.force_authenticate(self.student)
        resp = self.client.post("/api/exams/", {"title": "X", "duration_minutes": 5})
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_delete_exam(self):
        admin = User.objects.create_user("admin@x.com", "pass12345", name="A", role="admin")
        self.client.force_authenticate(admin)
        resp = self.client.delete(f"/api/exams/{self.exam.id}/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(Exam.objects.filter(pk=self.exam.id).exists())

    def test_teacher_cannot_delete_exam(self):
        # Delete is admin-only, even for the exam's owner.
        self.client.force_authenticate(self.teacher)
        resp = self.client.delete(f"/api/exams/{self.exam.id}/")
        self.assertEqual(resp.status_code, 403)
        self.assertTrue(Exam.objects.filter(pk=self.exam.id).exists())

    def test_student_cannot_delete_exam(self):
        self.client.force_authenticate(self.student)
        resp = self.client.delete(f"/api/exams/{self.exam.id}/")
        self.assertEqual(resp.status_code, 403)

    def test_teacher_only_sees_own_exams(self):
        self.client.force_authenticate(self.other)
        resp = self.client.get("/api/exams/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 0)

    def test_student_sees_available_exams(self):
        self.client.force_authenticate(self.student)
        resp = self.client.get("/api/exams/available/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)

    def test_attempt_renders_random_subset(self):
        # Pool of 5, render 2 per attempt.
        for i in range(5):
            q = Question.objects.create(exam=self.exam, type="mcq_single", text=f"q{i}", marks=1)
            Choice.objects.create(question=q, text="a", is_correct=True)
            Choice.objects.create(question=q, text="b", is_correct=False)
        self.exam.questions_per_attempt = 2
        self.exam.save()
        self.client.force_authenticate(self.student)
        r = self.client.post("/api/attempts/start/", {"exam": self.exam.id})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["total_marks"], 2)
        # The frozen subset endpoint returns exactly 2 questions, no correct flags.
        rq = self.client.get(f"/api/attempts/{r.data['id']}/questions/")
        self.assertEqual(len(rq.data), 2)
        self.assertNotIn("is_correct", rq.data[0]["choices"][0])

    def test_pass_threshold_computed(self):
        q = Question.objects.create(exam=self.exam, type="mcq_single", text="q", marks=1)
        Choice.objects.create(question=q, text="a", is_correct=True)
        Choice.objects.create(question=q, text="b", is_correct=False)
        self.exam.pass_threshold = 68
        self.exam.questions_per_attempt = 0
        self.exam.save()
        self.client.force_authenticate(self.student)
        start = self.client.post("/api/attempts/start/", {"exam": self.exam.id})
        aid = start.data["id"]
        correct = q.choices.filter(is_correct=True).values_list("id", flat=True)
        self.client.post(f"/api/attempts/{aid}/answer/", {"question": q.id, "selected_choices": list(correct)}, format="json")
        res = self.client.post(f"/api/attempts/{aid}/submit/", {})
        self.assertEqual(res.data["percentage"], 100.0)
        self.assertTrue(res.data["passed"])

    def test_start_attempt_enforces_max_attempts(self):
        self.exam.max_attempts = 1
        self.exam.save()
        self.client.force_authenticate(self.student)
        # First attempt + submit.
        r1 = self.client.post("/api/attempts/start/", {"exam": self.exam.id})
        self.assertEqual(r1.status_code, 201)
        attempt_id = r1.data["id"]
        self.client.post(f"/api/attempts/{attempt_id}/submit/", {})
        # Second start should be blocked.
        r2 = self.client.post("/api/attempts/start/", {"exam": self.exam.id})
        self.assertEqual(r2.status_code, 403)


class LeaderboardTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user("t@x.com", "pass12345", name="T", role="teacher")
        self.alice = User.objects.create_user("a@x.com", "pass12345", name="Alice", role="student")
        self.bob = User.objects.create_user("b@x.com", "pass12345", name="Bob", role="student")
        self.exam = Exam.objects.create(title="E1", owner=self.teacher, is_published=True, max_attempts=3)
        self.exam2 = Exam.objects.create(title="E2", owner=self.teacher, is_published=True)

    def _completed(self, exam, student, score, total_marks=10, status=ExamAttempt.Status.GRADED):
        a = ExamAttempt.objects.create(exam=exam, student=student, status=status, score=score)
        # Freeze a question subset so total_marks resolves deterministically.
        q = Question.objects.create(exam=exam, type="mcq_single", text="q", marks=total_marks)
        a.selected_questions.set([q])
        a.submitted_at = a.started_at
        a.save()
        return a

    def test_per_test_ranks_by_marks_highest_first(self):
        self._completed(self.exam, self.alice, score=4)
        self._completed(self.exam, self.bob, score=9)
        self.client.force_authenticate(self.teacher)
        resp = self.client.get(f"/api/exams/{self.exam.id}/leaderboard/")
        self.assertEqual(resp.status_code, 200)
        entries = resp.data["entries"]
        self.assertEqual([e["student_name"] for e in entries], ["Bob", "Alice"])
        self.assertEqual(entries[0]["rank"], 1)
        self.assertEqual(entries[1]["rank"], 2)

    def test_per_test_keeps_best_attempt_per_student(self):
        self._completed(self.exam, self.alice, score=3)
        self._completed(self.exam, self.alice, score=8)
        self.client.force_authenticate(self.alice)
        resp = self.client.get(f"/api/exams/{self.exam.id}/leaderboard/")
        self.assertEqual(resp.data["entry_count"], 1)
        self.assertEqual(resp.data["entries"][0]["score"], 8)
        self.assertTrue(resp.data["entries"][0]["is_me"])

    def test_overall_aggregates_marks_across_tests(self):
        self._completed(self.exam, self.alice, score=5)
        self._completed(self.exam2, self.alice, score=5)
        self._completed(self.exam, self.bob, score=9)
        self.client.force_authenticate(self.alice)
        resp = self.client.get("/api/leaderboard/")
        self.assertEqual(resp.status_code, 200)
        entries = resp.data["entries"]
        # Alice 10 total beats Bob 9.
        self.assertEqual(entries[0]["student_name"], "Alice")
        self.assertEqual(entries[0]["total_score"], 10)
        self.assertEqual(entries[0]["tests_taken"], 2)
        self.assertEqual(entries[1]["student_name"], "Bob")

    def test_leaderboard_exams_scoped_to_role(self):
        other = User.objects.create_user("o@x.com", "pass12345", name="O", role="teacher")
        Exam.objects.create(title="NotMine", owner=other, is_published=True)
        self.client.force_authenticate(self.teacher)
        resp = self.client.get("/api/leaderboard/exams/")
        self.assertEqual(resp.status_code, 200)
        titles = {e["title"] for e in resp.data}
        self.assertEqual(titles, {"E1", "E2"})

    def test_student_cannot_view_unpublished_exam_board(self):
        self.exam.is_published = False
        self.exam.save()
        self.client.force_authenticate(self.alice)
        resp = self.client.get(f"/api/exams/{self.exam.id}/leaderboard/")
        self.assertEqual(resp.status_code, 404)
