import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/store";
import { RequireAuth } from "./auth/guards";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";

import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { TeacherExamList } from "./pages/teacher/TeacherExamList";
import { ExamEditor } from "./pages/teacher/ExamEditor";
import { ExamResults } from "./pages/teacher/ExamResults";
import { ProctorReportPage } from "./pages/teacher/ProctorReportPage";
import { StudentDashboard } from "./pages/student/StudentDashboard";
import { ExamRunner } from "./pages/student/ExamRunner";
import { StudentResult } from "./pages/student/StudentResult";
import { Leaderboard } from "./pages/Leaderboard";
import { StudentAccounts } from "./pages/admin/StudentAccounts";
import { TeacherAccounts } from "./pages/admin/TeacherAccounts";

/** Send a logged-in user to their role's home; otherwise to login. */
function RoleHome() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === "student" ? "/student" : "/teacher"} replace />;
}

export function App() {
  const { loadMe, loading } = useAuth();

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  if (loading) return <Spinner />;

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/" element={<RoleHome />} />

      {/* Teacher / admin */}
      <Route
        path="/teacher"
        element={
          <RequireAuth roles={["teacher", "admin"]}>
            <Layout><TeacherExamList /></Layout>
          </RequireAuth>
        }
      />
      <Route
        path="/teacher/exams/:examId/edit"
        element={
          <RequireAuth roles={["teacher", "admin"]}>
            <Layout><ExamEditor /></Layout>
          </RequireAuth>
        }
      />
      <Route
        path="/teacher/exams/:examId/results"
        element={
          <RequireAuth roles={["teacher", "admin"]}>
            <Layout><ExamResults /></Layout>
          </RequireAuth>
        }
      />
      <Route
        path="/teacher/attempts/:attemptId/proctor"
        element={
          <RequireAuth roles={["teacher", "admin"]}>
            <Layout><ProctorReportPage /></Layout>
          </RequireAuth>
        }
      />

      {/* Student */}
      <Route
        path="/student"
        element={
          <RequireAuth roles={["student"]}>
            <Layout><StudentDashboard /></Layout>
          </RequireAuth>
        }
      />
      <Route
        path="/student/exams/:examId/run"
        element={
          <RequireAuth roles={["student"]}>
            <ExamRunner />
          </RequireAuth>
        }
      />
      <Route
        path="/student/attempts/:attemptId/result"
        element={
          <RequireAuth roles={["student"]}>
            <Layout><StudentResult /></Layout>
          </RequireAuth>
        }
      />
      {/* Admin only */}
      <Route
        path="/admin/students"
        element={
          <RequireAuth roles={["admin"]}>
            <Layout><StudentAccounts /></Layout>
          </RequireAuth>
        }
      />
      <Route
        path="/admin/teachers"
        element={
          <RequireAuth roles={["admin"]}>
            <Layout><TeacherAccounts /></Layout>
          </RequireAuth>
        }
      />

      {/* Leaderboard — shared across all roles */}
      <Route
        path="/leaderboard"
        element={
          <RequireAuth>
            <Layout><Leaderboard /></Layout>
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
