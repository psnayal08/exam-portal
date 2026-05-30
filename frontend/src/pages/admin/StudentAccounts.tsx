import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { User } from "../../api/types";
import { Badge, Button, Card, Input, Spinner } from "../../components/ui";

interface ResetResponse {
  detail: string;
  user_id: number;
  email: string;
  new_password?: string;
}

interface UserPage {
  count: number;
  next: string | null;
  previous: string | null;
  results: User[];
}

export function StudentAccounts() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [result, setResult] = useState<ResetResponse | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["student-accounts", page],
    queryFn: async () =>
      (await api.get<UserPage>(`/auth/users/?role=student&page=${page}`)).data,
  });

  const reset = useMutation({
    mutationFn: async (vars: { id: number; password?: string }) =>
      (
        await api.post<ResetResponse>(
          `/auth/users/${vars.id}/reset-password/`,
          vars.password ? { new_password: vars.password } : {},
        )
      ).data,
    onSuccess: (res) => {
      setResult(res);
      closeModal();
    },
  });

  const closeModal = () => {
    setSelected(null);
    setNewPassword("");
    reset.reset();
  };

  const term = search.trim().toLowerCase();
  const students =
    data?.results.filter(
      (u) =>
        !term ||
        u.email.toLowerCase().includes(term) ||
        u.name.toLowerCase().includes(term),
    ) ?? [];

  const totalPages = data ? Math.max(1, Math.ceil(data.count / 20)) : 1;

  if (isLoading) return <Spinner />;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold">Student Accounts</h1>
      <p className="mb-4 text-slate-500">Reset a student's password when they're locked out.</p>

      {result && (
        <Card className="mb-4 border-green-200 bg-green-50">
          <div className="flex items-start justify-between">
            <div>
              <p className="font-semibold text-green-800">Password reset for {result.email}</p>
              {result.new_password ? (
                <p className="mt-1 text-sm text-green-700">
                  Temporary password:{" "}
                  <code className="rounded bg-white px-2 py-0.5 font-mono text-green-900">
                    {result.new_password}
                  </code>{" "}
                  — share this securely; it won't be shown again.
                </p>
              ) : (
                <p className="mt-1 text-sm text-green-700">The new password you set is now active.</p>
              )}
            </div>
            <Button variant="ghost" onClick={() => setResult(null)}>Dismiss</Button>
          </div>
        </Card>
      )}

      <Card className="mb-4">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search this page by name or email…"
        />
      </Card>

      <div className="grid gap-3">
        {students.length === 0 && <p className="text-slate-500">No students found.</p>}
        {students.map((u) => (
          <Card key={u.id} className="flex items-center justify-between">
            <div>
              <p className="font-semibold">{u.name || "—"}</p>
              <p className="text-sm text-slate-500">{u.email}</p>
            </div>
            <div className="flex items-center gap-3">
              <Badge color="indigo">{u.role}</Badge>
              <Button variant="secondary" onClick={() => { setSelected(u); setResult(null); }}>
                Reset password
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {data && data.count > 20 && (
        <div className="mt-4 flex items-center justify-center gap-4">
          <Button variant="ghost" disabled={!data.previous} onClick={() => setPage((p) => p - 1)}>
            ← Prev
          </Button>
          <span className="text-sm text-slate-500">Page {page} of {totalPages}</span>
          <Button variant="ghost" disabled={!data.next} onClick={() => setPage((p) => p + 1)}>
            Next →
          </Button>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-md">
            <h2 className="text-lg font-bold">Reset password</h2>
            <p className="mt-1 text-sm text-slate-500">
              {selected.name || selected.email} · {selected.email}
            </p>

            <label className="mb-1 mt-4 block text-sm font-medium">New password (optional)</label>
            <Input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Leave blank to generate a temporary one"
            />
            <p className="mt-1 text-xs text-slate-400">Minimum 8 characters if provided.</p>

            {reset.isError && (
              <p className="mt-2 text-sm text-red-600">
                Could not reset — check the password meets the minimum length.
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={closeModal} disabled={reset.isPending}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  reset.mutate({ id: selected.id, password: newPassword.trim() || undefined })
                }
                disabled={reset.isPending}
              >
                {newPassword.trim() ? "Set password" : "Generate temporary"}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
