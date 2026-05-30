from django.contrib import admin

from .models import Answer, ExamAttempt


class AnswerInline(admin.TabularInline):
    model = Answer
    extra = 0
    readonly_fields = ("question", "text_answer", "is_correct", "awarded_marks")


@admin.register(ExamAttempt)
class ExamAttemptAdmin(admin.ModelAdmin):
    list_display = ("student", "exam", "status", "score", "integrity_score", "submitted_at")
    list_filter = ("status", "needs_manual_review")
    search_fields = ("student__email", "exam__title")
    inlines = [AnswerInline]
