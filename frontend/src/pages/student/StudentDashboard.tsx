import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { Attempt, StudentExam } from "../../api/types";
import { Badge, Button, Card, Spinner } from "../../components/ui";

export function StudentDashboard() {
  const { data: exams, isLoading } = useQuery({
    queryKey: ["available-exams"],
    queryFn: async () => (await api.get<StudentExam[]>("/exams/available/")).data,
  });

  const { data: attempts } = useQuery({
    queryKey: ["my-attempts"],
    queryFn: async () => (await api.get<{ results: Attempt[] }>("/attempts/")).data.results,
  });

  if (isLoading) return <Spinner />;

  const attemptsByExam = new Map<number, Attempt[]>();
  attempts?.forEach((a) => {
    const list = attemptsByExam.get(a.exam) ?? [];
    list.push(a);
    attemptsByExam.set(a.exam, list);
  });

  return (
    <div className="space-y-8">
      <section>
        <h1 className="mb-4 text-2xl font-bold">Available Exams</h1>
        {exams?.length === 0 && <p className="text-slate-500">No exams available right now.</p>}
        <div className="grid gap-3">
          {exams?.map((exam) => {
            const used = (attemptsByExam.get(exam.id) ?? []).filter((a) => a.status !== "in_progress").length;
            const exhausted = used >= exam.max_attempts;
            return (
              <Card key={exam.id} className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold">{exam.title}</h3>
                  <p className="text-sm text-slate-500">{exam.description}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {exam.question_count} questions · {exam.total_marks} marks · {exam.duration_minutes} min ·
                    {" "}attempts {used}/{exam.max_attempts}
                  </p>
                </div>
                {exhausted ? (
                  <Badge color="slate">No attempts left</Badge>
                ) : (
                  <Link to={`/student/exams/${exam.id}/run`}>
                    <Button>Start exam</Button>
                  </Link>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-bold">My Results</h2>
        {(!attempts || attempts.length === 0) && <p className="text-slate-500">No attempts yet.</p>}
        <div className="grid gap-3">
          {attempts?.filter((a) => a.status !== "in_progress").map((a) => (
            <Card key={a.id} className="flex items-center justify-between">
              <div>
                <p className="font-semibold">{a.exam_title}</p>
                <Badge color={a.status === "graded" ? "green" : "amber"}>{a.status}</Badge>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-bold">{a.score} / {a.total_marks ?? "—"}</span>
                <Link to={`/student/attempts/${a.id}/result`} className="text-sm font-medium text-indigo-600 hover:underline">
                  View →
                </Link>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
