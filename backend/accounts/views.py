import secrets

from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .permissions import IsAdmin, IsTeacherOrAdmin
from .serializers import (
    AdminCreateUserSerializer,
    AdminSetPasswordSerializer,
    EmailTokenObtainPairSerializer,
    RegisterSerializer,
    UserSerializer,
)

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]


class LoginView(TokenObtainPairView):
    serializer_class = EmailTokenObtainPairSerializer
    permission_classes = [permissions.AllowAny]


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user).data)


class UserListCreateView(generics.ListCreateAPIView):
    """List users (admin/teacher) and create accounts (admin only).

    Admins use POST here to provision teacher accounts from the dashboard.
    """

    queryset = User.objects.all().order_by("email")
    filterset_fields = ["role"]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAdmin()]
        return [IsTeacherOrAdmin()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return AdminCreateUserSerializer
        return UserSerializer


class AdminResetPasswordView(APIView):
    """Admin sets a new password for a student account.

    Accepts an optional ``new_password``; if omitted, a temporary password is
    generated and returned in the response so the admin can hand it over.
    """

    permission_classes = [IsAdmin]

    def post(self, request, user_id):
        target = get_object_or_404(User, pk=user_id)
        if target.role != User.Role.STUDENT:
            return Response(
                {"detail": "Only student passwords can be reset here."}, status=403
            )

        serializer = AdminSetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_password = serializer.validated_data.get("new_password")
        generated = not new_password
        if generated:
            new_password = secrets.token_urlsafe(9)

        target.set_password(new_password)
        target.save(update_fields=["password"])

        payload = {"detail": "Password reset.", "user_id": target.id, "email": target.email}
        if generated:
            # Only surfaced when we generated it — admin already knows a password they typed.
            payload["new_password"] = new_password
        return Response(payload)
