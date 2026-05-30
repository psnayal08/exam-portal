"""Auto-grading and integrity scoring for exam attempts."""

from __future__ import annotations

from django.utils import timezone

from exams.models import Question


# Per-event integrity penalties (points subtracted from a starting 100).
EVENT_PENALTIES = {
    "tab_switch": 5,
    "blur": 3,
    "fullscreen_exit": 5,
    "no_face": 4,
    "multiple_faces": 10,
    "no_audio": 1,
}


def grade_answer(answer) -> tuple[bool | None, float]:
    """Return (is_correct, awarded_marks) for a single answer.

    Short-answer questions are left ungraded (is_correct=None) for manual review.
    """
    question = answer.question
    if question.type == Question.Type.SHORT_ANSWER:
        return None, 0.0

    correct_ids = set(
        question.choices.filter(is_correct=True).values_list("id", flat=True)
    )
    selected_ids = set(answer.selected_choices.values_list("id", flat=True))

    # Objective questions require an exact match of the correct choice set.
    is_correct = selected_ids == correct_ids and len(correct_ids) > 0
    return is_correct, float(question.marks) if is_correct else 0.0


def compute_integrity_score(attempt) -> float:
    """Start at 100 and subtract weighted penalties for proctoring events."""
    penalty = 0
    for event in attempt.proctor_events.all():
        penalty += EVENT_PENALTIES.get(event.event_type, 0)
    return max(0.0, 100.0 - penalty)


def grade_attempt(attempt) -> None:
    """Grade every answer, set the score/status, and flag manual review if needed."""
    total = 0.0
    needs_review = False

    for answer in attempt.answers.select_related("question").all():
        is_correct, marks = grade_answer(answer)
        answer.is_correct = is_correct
        answer.awarded_marks = marks
        answer.save(update_fields=["is_correct", "awarded_marks"])
        if is_correct is None:
            needs_review = True
        total += marks

    attempt.score = total
    attempt.integrity_score = compute_integrity_score(attempt)
    attempt.needs_manual_review = needs_review
    attempt.status = (
        attempt.Status.GRADED if not needs_review else attempt.Status.SUBMITTED
    )
    if attempt.submitted_at is None:
        attempt.submitted_at = timezone.now()
    attempt.save()
