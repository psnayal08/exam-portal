import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type {
  Leaderboard as TestLeaderboard,
  LeaderboardExam,
  OverallLeaderboard,
} from "../api/types";
import { Badge, Card, Spinner } from "../components/ui";

function formatDuration(seconds: number | null): string {
  if (seconds == null) return "—";
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

function RankBadge({ rank }: { rank: number }) {
  return (
    <div className="w-12 text-center text-lg font-bold text-slate-700">
      {MEDALS[rank] ?? `#${rank}`}
    </div>
  );
}

function OverallBoard() {
  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard-overall"],
    queryFn: async () => (await api.get<OverallLeaderboard>("/leaderboard/")).data,
  });

  if (isLoading) return <Spinner />;
  if (!data || data.entry_count === 0)
    return <p className="text-slate-500">No completed attempts across any test yet.</p>;

  return (
    <div className="grid gap-2">
      <p className="text-sm text-slate-500">
        Aggregated across {data.exam_count} test{data.exam_count === 1 ? "" : "s"} · best attempt per test counts.
      </p>
      {data.entries.map((e) => (
        <Card
          key={e.student_id}
          className={`flex items-center justify-between ${e.is_me ? "ring-2 ring-indigo-400" : ""}`}
        >
          <div className="flex items-center gap-4">
            <RankBadge rank={e.rank} />
            <div>
              <p className="font-semibold">
                {e.student_name || e.student_email}
                {e.is_me && <span className="ml-2 text-xs font-medium text-indigo-600">(you)</span>}
              </p>
              <p className="text-sm text-slate-500">{e.tests_taken} test{e.tests_taken === 1 ? "" : "s"} taken</p>
            </div>
          </div>
          <div className="flex items-center gap-6 text-right">
            <div>
              <p className="text-xs text-slate-400">Total marks</p>
              <p className="text-lg font-bold">{e.total_score} / {e.total_marks}</p>
            </div>
            <div className="w-20">
              <p className="text-xs text-slate-400">Percentage</p>
              <Badge color="indigo">{e.percentage}%</Badge>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

function TestBoard({
  examId,
  exams,
  onSelect,
}: {
  examId: string;
  exams: LeaderboardExam[];
  onSelect: (id: string) => void;
}) {
  const { data, isLoading } = useQuery({
    enabled: !!examId,
    queryKey: ["leaderboard-test", examId],
    queryFn: async () => (await api.get<TestLeaderboard>(`/exams/${examId}/leaderboard/`)).data,
  });

  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <label className="text-sm font-medium text-slate-600">Test:</label>
        <select
          value={examId}
          onChange={(e) => onSelect(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="" disabled>Select a test…</option>
          {exams.map((ex) => (
            <option key={ex.id} value={ex.id}>{ex.title}</option>
          ))}
        </select>
      </div>

      {!examId && <p className="text-slate-500">Pick a test to see its leaderboard.</p>}
      {examId && isLoading && <Spinner />}
      {examId && !isLoading && data && data.entry_count === 0 && (
        <p className="text-slate-500">No completed attempts for this test yet.</p>
      )}

      {examId && data && data.entry_count > 0 && (
        <div className="grid gap-2">
          {data.entries.map((e) => (
            <Card
              key={e.attempt_id}
              className={`flex items-center justify-between ${e.is_me ? "ring-2 ring-indigo-400" : ""}`}
            >
              <div className="flex items-center gap-4">
                <RankBadge rank={e.rank} />
                <div>
                  <p className="font-semibold">
                    {e.student_name || e.student_email}
                    {e.is_me && <span className="ml-2 text-xs font-medium text-indigo-600">(you)</span>}
                  </p>
                  <p className="text-sm text-slate-500">Time: {formatDuration(e.time_taken_seconds)}</p>
                </div>
              </div>
              <div className="flex items-center gap-6 text-right">
                <div>
                  <p className="text-xs text-slate-400">Marks</p>
                  <p className="text-lg font-bold">{e.score} / {e.total_marks}</p>
                </div>
                <div className="w-20">
                  <p className="text-xs text-slate-400">Percentage</p>
                  <Badge color={e.passed ? "green" : "red"}>{e.percentage}%</Badge>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function Leaderboard() {
  const [params, setParams] = useSearchParams();
  const examId = params.get("exam") ?? "";
  // "By test" is active when a test is selected; otherwise default to overall.
  const view = params.get("view") === "test" || examId ? "test" : "overall";

  const { data: exams } = useQuery({
    queryKey: ["leaderboard-exams"],
    queryFn: async () => (await api.get<LeaderboardExam[]>("/leaderboard/exams/")).data,
  });

  const showOverall = () => setParams({}, { replace: true });
  const showTest = () => setParams({ view: "test" }, { replace: true });
  const selectExam = (id: string) =>
    setParams(id ? { view: "test", exam: id } : { view: "test" }, { replace: true });

  const tabClass = (active: boolean) =>
    `rounded-md px-4 py-2 text-sm font-medium transition ${
      active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
    }`;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">🏆 Leaderboard</h1>

      <div className="mb-6 flex gap-2">
        <button className={tabClass(view === "overall")} onClick={showOverall}>
          All tests
        </button>
        <button className={tabClass(view === "test")} onClick={showTest}>
          By test
        </button>
      </div>

      {view === "overall" ? (
        <OverallBoard />
      ) : (
        <TestBoard examId={examId} exams={exams ?? []} onSelect={selectExam} />
      )}
    </div>
  );
}
