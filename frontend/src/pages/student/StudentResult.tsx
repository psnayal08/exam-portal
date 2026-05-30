import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { AttemptResult, ReviewChoice, ReviewItem } from "../../api/types";
import { Badge, Card, Spinner } from "../../components/ui";

const LETTERS = "ABCDEFGH".split("");

export function StudentResult() {
  const { attemptId } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["attempt-result", attemptId],
    queryFn: async () => (await api.get<AttemptResult>(`/attempts/${attemptId}/result/`)).data,
  });

  if (isLoading || !data) return <Spinner />;

  return (
    <div className="space-y-6">
      <Link to="/student" className="text-sm text-indigo-600 hover:underline">← Back to dashboard</Link>

      <h1 className="text-2xl font-bold">{data.exam.title} — result</h1>

      {/* Summary banner (mirrors the reference assessment) */}
      <Card>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-4xl font-bold">{data.percentage}%</p>
            <p className="mt-1 text-sm text-slate-500">
              Pass threshold: {data.pass_threshold}% · status: {data.status}
            </p>
            <p className="text-sm text-slate-500">
              Score {data.score} / {data.total_marks} · Integrity{" "}
              <Badge color={data.integrity_score >= 85 ? "green" : data.integrity_score >= 60 ? "amber" : "red"}>
                {data.integrity_score}%
              </Badge>
            </p>
          </div>
          <span className={`text-lg font-bold ${data.passed ? "text-green-600" : "text-red-600"}`}>
            {data.passed ? "Passed" : "Failed"}
          </span>
        </div>
      </Card>

      {/* Per-question review */}
      <div className="space-y-4">
        {data.review.map((item, i) => (
          <ReviewCard key={item.question_id} index={i} item={item} />
        ))}
      </div>

      <Link to="/student" className="inline-block text-sm font-medium text-indigo-600 hover:underline">
        ← Back to dashboard
      </Link>
    </div>
  );
}

function ReviewCard({ index, item }: { index: number; item: ReviewItem }) {
  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-4">
        <p className="font-medium">
          {index + 1}. {item.text}
        </p>
        <span className={`shrink-0 text-sm font-medium ${item.is_correct ? "text-green-600" : "text-red-600"}`}>
          {item.is_correct ? "Correct" : "Incorrect"}
        </span>
      </div>

      <div className="space-y-2">
        {item.choices.map((c, j) => (
          <ChoiceRow key={c.id} letter={LETTERS[j]} choice={c} />
        ))}
      </div>

      {item.explanation && (
        <p className="mt-3 text-sm text-slate-600">
          <span className="font-semibold">Explanation:</span> {item.explanation}
        </p>
      )}
    </Card>
  );
}

function ChoiceRow({ letter, choice }: { letter: string; choice: ReviewChoice }) {
  // Border/colour cues: correct answers green; a wrong pick red.
  const wrongPick = choice.selected && !choice.is_correct;
  const border = choice.is_correct
    ? "border-green-300 bg-green-50/40"
    : wrongPick
    ? "border-red-300 bg-red-50/40"
    : "border-slate-200";

  return (
    <div className={`flex items-center justify-between rounded-md border px-3 py-2 ${border}`}>
      <span className="text-sm">
        <span className="mr-2 text-slate-400">{letter}</span>
        {choice.text}
      </span>
      <span className="flex items-center gap-3 text-xs font-medium">
        {choice.selected && <span className="text-slate-500">your pick</span>}
        {choice.is_correct && <span className="text-green-600">correct</span>}
      </span>
    </div>
  );
}
