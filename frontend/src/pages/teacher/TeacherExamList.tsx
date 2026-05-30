import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import { useAuth } from "../../auth/store";
import type { Exam } from "../../api/types";
import { Badge, Button, Card, Input, Spinner } from "../../components/ui";

export function TeacherExamList() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [title, setTitle] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["exams"],
    queryFn: async () => (await api.get<{ results: Exam[] }>("/exams/")).data.results,
  });

  const createExam = useMutation({
    mutationFn: async () =>
      (await api.post<Exam>("/exams/", { title: title || "Untitled exam", duration_minutes: 30 })).data,
    onSuccess: () => {
      setTitle("");
      qc.invalidateQueries({ queryKey: ["exams"] });
    },
  });

  const deleteExam = useMutation({
    mutationFn: async (id: number) => api.delete(`/exams/${id}/`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exams"] }),
  });

  const handleDelete = (exam: Exam) => {
    if (window.confirm(`Delete "${exam.title}"? This removes its questions and all attempts permanently.`)) {
      deleteExam.mutate(exam.id);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">My Exams</h1>

      <Card className="mb-6">
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <label className="mb-1 block text-sm font-medium">New exam title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Midterm — Biology" />
          </div>
          <Button onClick={() => createExam.mutate()} disabled={createExam.isPending}>
            + Create exam
          </Button>
        </div>
      </Card>

      <div className="grid gap-3">
        {data?.length === 0 && <p className="text-slate-500">No exams yet. Create your first one above.</p>}
        {data?.map((exam) => (
          <Card key={exam.id} className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{exam.title}</h3>
                {exam.is_published ? <Badge color="green">Published</Badge> : <Badge color="amber">Draft</Badge>}
              </div>
              <p className="text-sm text-slate-500">
                {exam.question_count} questions · {exam.total_marks} marks · {exam.duration_minutes} min
              </p>
            </div>
            <div className="flex gap-2">
              <Link to={`/teacher/exams/${exam.id}/edit`}>
                <Button variant="secondary">Edit</Button>
              </Link>
              <Link to={`/teacher/exams/${exam.id}/results`}>
                <Button variant="ghost">Results</Button>
              </Link>
              {isAdmin && (
                <Button
                  variant="danger"
                  onClick={() => handleDelete(exam)}
                  disabled={deleteExam.isPending}
                >
                  Delete
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
