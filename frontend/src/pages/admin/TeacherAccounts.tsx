import { useState } from "react";
import { AxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { User } from "../../api/types";
import { Badge, Button, Card, Input, Spinner } from "../../components/ui";

interface UserPage {
  count: number;
  next: string | null;
  previous: string | null;
  results: User[];
}

const EMPTY = { name: "", email: "", password: "" };

export function TeacherAccounts() {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["teacher-accounts"],
    queryFn: async () => (await api.get<UserPage>("/auth/users/?role=teacher")).data,
  });

  const create = useMutation({
    mutationFn: async () =>
      (await api.post<User>("/auth/users/", { ...form, role: "teacher" })).data,
    onSuccess: () => {
      setForm(EMPTY);
      setError("");
      qc.invalidateQueries({ queryKey: ["teacher-accounts"] });
    },
    onError: (err) => {
      const ax = err as AxiosError<Record<string, string[]>>;
      const first = ax.response?.data && Object.values(ax.response.data)[0];
      setError(Array.isArray(first) ? first[0] : "Could not create teacher.");
    },
  });

  if (isLoading) return <Spinner />;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold">Teacher Accounts</h1>
      <p className="mb-4 text-slate-500">Register teachers — they can't sign up themselves.</p>

      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">Register a teacher</h2>
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <Input
            required
            placeholder="Full name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            required
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            required
            type="text"
            minLength={8}
            placeholder="Initial password (min 8)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <div className="sm:col-span-3 flex items-center gap-3">
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Creating…" : "+ Register teacher"}
            </Button>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </form>
      </Card>

      <h2 className="mb-3 font-semibold">Teachers</h2>
      <div className="grid gap-3">
        {data?.results.length === 0 && <p className="text-slate-500">No teachers yet.</p>}
        {data?.results.map((u) => (
          <Card key={u.id} className="flex items-center justify-between">
            <div>
              <p className="font-semibold">{u.name || "—"}</p>
              <p className="text-sm text-slate-500">{u.email}</p>
            </div>
            <Badge color="indigo">{u.role}</Badge>
          </Card>
        ))}
      </div>
    </div>
  );
}
