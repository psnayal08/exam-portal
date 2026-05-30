import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { Attempt } from "../../api/types";
import { Badge, Card, Spinner } from "../../components/ui";

function integrityColor(score: number) {
  if (score >= 85) return "green";
  if (score >= 60) return "amber";
  return "red";
}

export function ExamResults() {
  const { examId } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["exam-results", examId],
    queryFn: async () => (await api.get<Attempt[]>(`/exams/${examId}/results/`)).data,
  });

  if (isLoading) return <Spinner />;

  return (
    <div>
      <Link to="/teacher" className="text-sm text-indigo-600 hover:underline">← Back to exams</Link>
      <div className="mb-4 mt-2 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Results</h1>
        <Link to={`/leaderboard?exam=${examId}`} className="text-sm font-medium text-indigo-600 hover:underline">
          🏆 Leaderboard →
        </Link>
      </div>

      {data?.length === 0 && <p className="text-slate-500">No attempts yet.</p>}

      <div className="grid gap-3">
        {data?.map((a) => (
          <Card key={a.id} className="flex items-center justify-between">
            <div>
              <p className="font-semibold">{a.student_name || a.student_email}</p>
              <p className="text-sm text-slate-500">{a.student_email}</p>
              <div className="mt-1 flex items-center gap-2">
                <Badge color={a.status === "graded" ? "green" : a.status === "in_progress" ? "slate" : "amber"}>
                  {a.status}
                </Badge>
                {a.needs_manual_review && <Badge color="amber">needs review</Badge>}
              </div>
            </div>
            <div className="flex items-center gap-6 text-right">
              <div>
                <p className="text-xs text-slate-400">Score</p>
                <p className="text-lg font-bold">{a.score} / {a.total_marks ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Integrity</p>
                <Badge color={integrityColor(a.integrity_score)}>{a.integrity_score}%</Badge>
              </div>
              <Link to={`/teacher/attempts/${a.id}/proctor`} className="text-sm font-medium text-indigo-600 hover:underline">
                Proctor report →
              </Link>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
