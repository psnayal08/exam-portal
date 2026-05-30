from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsTeacherOrAdmin(BasePermission):
    """Allow only teacher/admin users."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_teacher_or_admin
        )


class IsStudent(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == "student"
        )


class IsAdmin(BasePermission):
    """Allow only admin users."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == "admin"
        )


class IsOwnerTeacherOrReadOnly(BasePermission):
    """Object-level: teachers/admins may write only objects they own.

    Assumes the object exposes an ``owner`` attribute. Admins may write any.
    """

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        if not request.user.is_teacher_or_admin:
            return False
        if request.user.role == "admin":
            return True
        return getattr(obj, "owner_id", None) == request.user.id
