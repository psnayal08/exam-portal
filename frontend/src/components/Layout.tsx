import { Link, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../auth/store";
import { Badge, Button } from "./ui";

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const home = user?.role === "student" ? "/student" : "/teacher";

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-6">
            <Link to={home} className="text-lg font-semibold text-indigo-700">
              🎓 Exam Portal
            </Link>
            {user && (
              <nav className="flex items-center gap-4 text-sm font-medium">
                <Link to={home} className="text-slate-600 hover:text-indigo-700">
                  {user.role === "student" ? "Dashboard" : "Exams"}
                </Link>
                <Link to="/leaderboard" className="text-slate-600 hover:text-indigo-700">
                  🏆 Leaderboard
                </Link>
                {user.role === "admin" && (
                  <>
                    <Link to="/admin/teachers" className="text-slate-600 hover:text-indigo-700">
                      Teachers
                    </Link>
                    <Link to="/admin/students" className="text-slate-600 hover:text-indigo-700">
                      Students
                    </Link>
                  </>
                )}
              </nav>
            )}
          </div>
          {user && (
            <div className="flex items-center gap-3 text-sm">
              <span className="text-slate-600">{user.name || user.email}</span>
              <Badge color="indigo">{user.role}</Badge>
              <Button variant="ghost" onClick={handleLogout}>
                Logout
              </Button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
