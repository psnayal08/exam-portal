from rest_framework import serializers

from exams.serializers import StudentExamSerializer
from .models import Answer, ExamAttempt


class AnswerSerializer(serializers.ModelSerializer):
    selected_choices = serializers.PrimaryKeyRelatedField(
        many=True, read_only=True
    )

    class Meta:
        model = Answer
        fields = [
            "id", "question", "selected_choices", "text_answer",
            "is_correct", "awarded_marks",
        ]


class ExamAttemptSerializer(serializers.ModelSerializer):
    exam_title = serializers.CharField(source="exam.title", read_only=True)
    student_name = serializers.CharField(source="student.name", read_only=True)
    student_email = serializers.CharField(source="student.email", read_only=True)
    # Marks are scoped to the subset rendered for this attempt, not the whole pool.
    total_marks = serializers.IntegerField(read_only=True)
    percentage = serializers.FloatField(read_only=True)
    passed = serializers.BooleanField(read_only=True)
    pass_threshold = serializers.IntegerField(source="exam.pass_threshold", read_only=True)

    class Meta:
        model = ExamAttempt
        fields = [
            "id", "exam", "exam_title", "student", "student_name", "student_email",
            "started_at", "submitted_at", "status", "score", "total_marks",
            "percentage", "passed", "pass_threshold",
            "integrity_score", "needs_manual_review",
        ]
        read_only_fields = fields


class AttemptResultSerializer(serializers.ModelSerializer):
    """Detailed result: per-question review with correct markers and explanations."""

    exam = StudentExamSerializer(read_only=True)
    total_marks = serializers.IntegerField(read_only=True)
    percentage = serializers.FloatField(read_only=True)
    passed = serializers.BooleanField(read_only=True)
    pass_threshold = serializers.IntegerField(source="exam.pass_threshold", read_only=True)
    review = serializers.SerializerMethodField()

    class Meta:
        model = ExamAttempt
        fields = [
            "id", "exam", "status", "score", "total_marks", "percentage",
            "passed", "pass_threshold", "integrity_score", "needs_manual_review",
            "submitted_at", "review",
        ]

    def get_review(self, attempt):
        # Map each rendered question to the student's answer (if any).
        answers = {a.question_id: a for a in attempt.answers.all()}
        questions = attempt.selected_questions.all().order_by("order", "id").prefetch_related("choices")
        out = []
        for q in questions:
            ans = answers.get(q.id)
            selected_ids = set(ans.selected_choices.values_list("id", flat=True)) if ans else set()
            out.append({
                "question_id": q.id,
                "type": q.type,
                "text": q.text,
                "marks": q.marks,
                "explanation": q.explanation,
                "is_correct": ans.is_correct if ans else False,
                "awarded_marks": ans.awarded_marks if ans else 0,
                "text_answer": ans.text_answer if ans else "",
                "choices": [
                    {
                        "id": c.id,
                        "text": c.text,
                        "is_correct": c.is_correct,
                        "selected": c.id in selected_ids,
                    }
                    for c in q.choices.all()
                ],
            })
        return out
