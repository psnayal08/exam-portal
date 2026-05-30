from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "name", "role", "date_joined"]
        read_only_fields = ["id", "date_joined"]


class RegisterSerializer(serializers.ModelSerializer):
    """Public self-registration — students only. Teacher/admin accounts are
    provisioned by an admin (see AdminCreateUserSerializer)."""

    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ["id", "email", "name", "password"]

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User.objects.create_user(
            password=password, role=User.Role.STUDENT, **validated_data
        )
        return user


class AdminCreateUserSerializer(serializers.ModelSerializer):
    """Admin-provisioned account (e.g. teachers). Cannot create admins."""

    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ["id", "email", "name", "password", "role"]

    def validate_role(self, value):
        if value == User.Role.ADMIN:
            raise serializers.ValidationError("Cannot create admin accounts here.")
        return value

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User.objects.create_user(password=password, **validated_data)
        return user


class AdminSetPasswordSerializer(serializers.Serializer):
    """Admin-initiated password reset. Password is optional — when omitted a
    temporary one is generated and returned so the admin can share it."""

    new_password = serializers.CharField(
        write_only=True, min_length=8, required=False, allow_blank=False
    )


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    """JWT login that embeds role/name claims and returns the user object."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["name"] = user.name
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        return data
