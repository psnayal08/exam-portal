from rest_framework import serializers

from .models import Choice, Exam, Question


# ---- Authoring serializers (teacher/admin) — full data including correct answers ----
class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ["id", "text", "is_correct", "order"]


class QuestionSerializer(serializers.ModelSerializer):
    choices = ChoiceSerializer(many=True, required=False)

    class Meta:
        model = Question
        fields = ["id", "type", "text", "explanation", "marks", "order", "choices"]

    def create(self, validated_data):
        choices = validated_data.pop("choices", [])
        question = Question.objects.create(**validated_data)
        for choice in choices:
            Choice.objects.create(question=question, **choice)
        return question

    def update(self, instance, validated_data):
        choices = validated_data.pop("choices", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if choices is not None:
            # Replace the choice set wholesale — simplest correct behavior for the editor.
            instance.choices.all().delete()
            for choice in choices:
                Choice.objects.create(question=instance, **choice)
        return instance


class ExamSerializer(serializers.ModelSerializer):
    questions = QuestionSerializer(many=True, read_only=True)
    total_marks = serializers.IntegerField(read_only=True)
    owner_name = serializers.CharField(source="owner.name", read_only=True)
    question_count = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = [
            "id", "title", "description", "owner", "owner_name",
            "duration_minutes", "start_at", "end_at", "shuffle_questions",
            "max_attempts", "questions_per_attempt", "pass_threshold",
            "is_published", "total_marks", "question_count",
            "questions", "created_at", "updated_at",
        ]
        read_only_fields = ["owner", "created_at", "updated_at"]

    def get_question_count(self, obj):
        return obj.questions.count()


# ---- Student-facing serializers — correct answers hidden ----
class StudentChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ["id", "text", "order"]


class StudentQuestionSerializer(serializers.ModelSerializer):
    choices = StudentChoiceSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = ["id", "type", "text", "marks", "order", "choices"]


class StudentExamSerializer(serializers.ModelSerializer):
    """Exam metadata for the student dashboard (no questions)."""

    question_count = serializers.SerializerMethodField()
    total_marks = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = [
            "id", "title", "description", "duration_minutes",
            "start_at", "end_at", "max_attempts", "questions_per_attempt",
            "pass_threshold", "total_marks", "question_count",
        ]

    def get_question_count(self, obj):
        # Students see how many questions their attempt will render, not the pool size.
        return obj.questions_per_attempt or obj.questions.count()

    def get_total_marks(self, obj):
        # Approximate marks a student will face (assumes the pool is marks-uniform).
        if obj.questions_per_attempt:
            first = obj.questions.first()
            per = first.marks if first else 1
            return obj.questions_per_attempt * per
        return obj.total_marks
