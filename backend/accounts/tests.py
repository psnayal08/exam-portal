from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class AdminResetPasswordTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user("admin@x.com", "pass12345", name="Admin", role="admin")
        self.teacher = User.objects.create_user("t@x.com", "pass12345", name="T", role="teacher")
        self.student = User.objects.create_user("s@x.com", "oldpass12345", name="S", role="student")

    def _url(self, user):
        return f"/api/auth/users/{user.id}/reset-password/"

    def test_admin_sets_explicit_password(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(self._url(self.student), {"new_password": "brandnew123"})
        self.assertEqual(resp.status_code, 200)
        self.assertNotIn("new_password", resp.data)  # admin chose it; not echoed back
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password("brandnew123"))

    def test_admin_generates_temp_password(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(self._url(self.student), {})
        self.assertEqual(resp.status_code, 200)
        temp = resp.data["new_password"]
        self.assertTrue(temp)
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password(temp))

    def test_short_password_rejected(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(self._url(self.student), {"new_password": "short"})
        self.assertEqual(resp.status_code, 400)
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password("oldpass12345"))  # unchanged

    def test_cannot_reset_non_student(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(self._url(self.teacher), {"new_password": "brandnew123"})
        self.assertEqual(resp.status_code, 403)

    def test_teacher_cannot_reset(self):
        self.client.force_authenticate(self.teacher)
        resp = self.client.post(self._url(self.student), {"new_password": "brandnew123"})
        self.assertEqual(resp.status_code, 403)

    def test_student_cannot_reset(self):
        self.client.force_authenticate(self.student)
        resp = self.client.post(self._url(self.student), {"new_password": "brandnew123"})
        self.assertEqual(resp.status_code, 403)

    def test_anonymous_cannot_reset(self):
        resp = self.client.post(self._url(self.student), {"new_password": "brandnew123"})
        self.assertEqual(resp.status_code, 401)


class RegistrationTests(APITestCase):
    def test_public_registration_creates_student(self):
        resp = self.client.post(
            "/api/auth/register/",
            {"name": "Stu", "email": "stu@x.com", "password": "pass12345"},
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(User.objects.get(email="stu@x.com").role, "student")

    def test_public_registration_ignores_role_field(self):
        # Even if a role is supplied, the public endpoint forces student.
        resp = self.client.post(
            "/api/auth/register/",
            {"name": "Sneaky", "email": "sneaky@x.com", "password": "pass12345", "role": "teacher"},
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(User.objects.get(email="sneaky@x.com").role, "student")


class AdminCreateTeacherTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user("admin@x.com", "pass12345", name="Admin", role="admin")
        self.teacher = User.objects.create_user("t@x.com", "pass12345", name="T", role="teacher")
        self.student = User.objects.create_user("s@x.com", "pass12345", name="S", role="student")

    def test_admin_creates_teacher(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            "/api/auth/users/",
            {"name": "New Teach", "email": "nt@x.com", "password": "pass12345", "role": "teacher"},
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(User.objects.get(email="nt@x.com").role, "teacher")

    def test_admin_cannot_create_admin(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            "/api/auth/users/",
            {"name": "A2", "email": "a2@x.com", "password": "pass12345", "role": "admin"},
        )
        self.assertEqual(resp.status_code, 400)

    def test_teacher_cannot_create_users(self):
        self.client.force_authenticate(self.teacher)
        resp = self.client.post(
            "/api/auth/users/",
            {"name": "X", "email": "x@x.com", "password": "pass12345", "role": "teacher"},
        )
        self.assertEqual(resp.status_code, 403)

    def test_teacher_can_still_list_users(self):
        self.client.force_authenticate(self.teacher)
        resp = self.client.get("/api/auth/users/?role=teacher")
        self.assertEqual(resp.status_code, 200)
