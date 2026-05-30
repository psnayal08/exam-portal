from django.contrib import admin

from .models import ProctorEvent, Snapshot


@admin.register(ProctorEvent)
class ProctorEventAdmin(admin.ModelAdmin):
    list_display = ("attempt", "event_type", "severity", "timestamp")
    list_filter = ("event_type", "severity")


@admin.register(Snapshot)
class SnapshotAdmin(admin.ModelAdmin):
    list_display = ("attempt", "trigger", "captured_at", "linked_event")
    list_filter = ("trigger",)
