from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    AdminResetPasswordView,
    LoginView,
    MeView,
    RegisterView,
    UserListCreateView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="register"),
    path("login/", LoginView.as_view(), name="login"),
    path("refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("me/", MeView.as_view(), name="me"),
    path("users/", UserListCreateView.as_view(), name="users"),
    path(
        "users/<int:user_id>/reset-password/",
        AdminResetPasswordView.as_view(),
        name="user-reset-password",
    ),
]
