from django.db import models

from attempts.models import ExamAttempt


class ProctorEvent(models.Model):
    class Type(models.TextChoices):
        TAB_SWITCH = "tab_switch", "Tab Switch"
        BLUR = "blur", "Window Blur"
        FULLSCREEN_EXIT = "fullscreen_exit", "Fullscreen Exit"
        NO_FACE = "no_face", "No Face Detected"
        MULTIPLE_FACES = "multiple_faces", "Multiple Faces"
        NO_AUDIO = "no_audio", "No Audio"

    class Severity(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"

    attempt = models.ForeignKey(
        ExamAttempt, on_delete=models.CASCADE, related_name="proctor_events"
    )
    event_type = models.CharField(max_length=20, choices=Type.choices)
    severity = models.CharField(
        max_length=10, choices=Severity.choices, default=Severity.MEDIUM
    )
    timestamp = models.DateTimeField(auto_now_add=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["timestamp"]

    def __str__(self):
        return f"{self.event_type} @ attempt {self.attempt_id}"


def snapshot_upload_path(instance, filename):
    return f"snapshots/attempt_{instance.attempt_id}/{filename}"


class Snapshot(models.Model):
    class Trigger(models.TextChoices):
        PERIODIC = "periodic", "Periodic"
        EVENT = "event", "Event-triggered"

    attempt = models.ForeignKey(
        ExamAttempt, on_delete=models.CASCADE, related_name="snapshots"
    )
    image = models.ImageField(upload_to=snapshot_upload_path)
    captured_at = models.DateTimeField(auto_now_add=True)
    trigger = models.CharField(
        max_length=10, choices=Trigger.choices, default=Trigger.PERIODIC
    )
    linked_event = models.ForeignKey(
        ProctorEvent, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="snapshots",
    )

    class Meta:
        ordering = ["captured_at"]

    def __str__(self):
        return f"Snapshot({self.trigger}) @ attempt {self.attempt_id}"
