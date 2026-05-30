from rest_framework import serializers

from .models import ProctorEvent, Snapshot


class ProctorEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProctorEvent
        fields = ["id", "attempt", "event_type", "severity", "timestamp", "metadata"]
        read_only_fields = ["id", "timestamp"]


class SnapshotSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Snapshot
        fields = ["id", "attempt", "image", "image_url", "captured_at", "trigger", "linked_event"]
        read_only_fields = ["id", "captured_at", "image_url"]
        extra_kwargs = {"image": {"write_only": True}}

    def get_image_url(self, obj):
        request = self.context.get("request")
        if obj.image and request:
            return request.build_absolute_uri(obj.image.url)
        return obj.image.url if obj.image else None
