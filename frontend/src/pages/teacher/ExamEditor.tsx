import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { Exam, Question, QuestionType } from "../../api/types";
import { Badge, Button, Card, Input, Spinner } from "../../components/ui";

const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "mcq_single", label: "Multiple Choice (single)" },
  { value: "mcq_multi", label: "Multiple Choice (multiple)" },
  { value: "true_false", label: "True / False" },
  { value: "short_answer", label: "Short Answer" },
];

function blankQuestion(order: number): Question {
  return {
    type: "mcq_single",
    text: "",
    explanation: "",
    marks: 1,
    order,
    choices: [
      { text: "", is_correct: true },
      { text: "", is_correct: false },
    ],
  };
}

export function ExamEditor() {
  const { examId } = useParams();
  const qc = useQueryClient();

  const { data: exam, isLoading } = useQuery({
    queryKey: ["exam", examId],
    queryFn: async () => (await api.get<Exam>(`/exams/${examId}/`)).data,
  });

  if (isLoading || !exam) return <Spinner />;
  return <Editor exam={exam} onSaved={() => qc.invalidateQueries({ queryKey: ["exam", examId] })} />;
}

function Editor({ exam, onSaved }: { exam: Exam; onSaved: () => void }) {
  const [settings, setSettings] = useState({
    title: exam.title,
    description: exam.description,
    duration_minutes: exam.duration_minutes,
    max_attempts: exam.max_attempts,
    questions_per_attempt: exam.questions_per_attempt,
    pass_threshold: exam.pass_threshold,
    shuffle_questions: exam.shuffle_questions,
    is_published: exam.is_published,
  });

  const saveSettings = useMutation({
    mutationFn: async () => (await api.patch(`/exams/${exam.id}/`, settings)).data,
    onSuccess: onSaved,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/teacher" className="text-sm text-indigo-600 hover:underline">← Back to exams</Link>
        <div className="flex items-center gap-2">
          {settings.is_published ? <Badge color="green">Published</Badge> : <Badge color="amber">Draft</Badge>}
          <span className="text-sm text-slate-500">{exam.total_marks} marks total</span>
        </div>
      </div>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Exam settings</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium">Title</label>
            <Input value={settings.title} onChange={(e) => setSettings({ ...settings, title: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium">Description</label>
            <textarea
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              rows={2}
              value={settings.description}
              onChange={(e) => setSettings({ ...settings, description: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Duration (minutes)</label>
            <Input type="number" min={1} value={settings.duration_minutes}
              onChange={(e) => setSettings({ ...settings, duration_minutes: Number(e.target.value) })} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Max attempts</label>
            <Input type="number" min={1} value={settings.max_attempts}
              onChange={(e) => setSettings({ ...settings, max_attempts: Number(e.target.value) })} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Questions per attempt (0 = all)</label>
            <Input type="number" min={0} value={settings.questions_per_attempt}
              onChange={(e) => setSettings({ ...settings, questions_per_attempt: Number(e.target.value) })} />
            <p className="mt-1 text-xs text-slate-400">Randomly drawn from the question pool for each attempt.</p>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Pass threshold (%)</label>
            <Input type="number" min={0} max={100} value={settings.pass_threshold}
              onChange={(e) => setSettings({ ...settings, pass_threshold: Number(e.target.value) })} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.shuffle_questions}
              onChange={(e) => setSettings({ ...settings, shuffle_questions: e.target.checked })} />
            Shuffle question order
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.is_published}
              onChange={(e) => setSettings({ ...settings, is_published: e.target.checked })} />
            Published (visible to students)
          </label>
        </div>
        <div className="mt-4">
          <Button onClick={() => saveSettings.mutate()} disabled={saveSettings.isPending}>
            {saveSettings.isPending ? "Saving…" : "Save settings"}
          </Button>
        </div>
      </Card>

      <QuestionsSection exam={exam} onChanged={onSaved} />
    </div>
  );
}

function QuestionsSection({ exam, onChanged }: { exam: Exam; onChanged: () => void }) {
  const qc = useQueryClient();
  const { data: questions } = useQuery({
    queryKey: ["questions", exam.id],
    queryFn: async () => (await api.get<Question[]>(`/exams/${exam.id}/questions/`)).data,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["questions", exam.id] });
    onChanged();
  };

  const [draft, setDraft] = useState<Question | null>(null);

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Questions ({questions?.length ?? 0})</h2>
        {!draft && (
          <Button variant="secondary" onClick={() => setDraft(blankQuestion(questions?.length ?? 0))}>
            + Add question
          </Button>
        )}
      </div>

      {draft && (
        <QuestionForm
          examId={exam.id}
          initial={draft}
          onCancel={() => setDraft(null)}
          onSaved={() => { setDraft(null); refresh(); }}
        />
      )}

      <div className="mt-4 space-y-3">
        {questions?.map((q, i) => (
          <QuestionRow key={q.id} index={i} question={q} examId={exam.id} onChanged={refresh} />
        ))}
      </div>
    </Card>
  );
}

function QuestionRow({ index, question, examId, onChanged }: {
  index: number; question: Question; examId: number; onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const del = useMutation({
    mutationFn: async () => api.delete(`/questions/${question.id}/`),
    onSuccess: onChanged,
  });

  if (editing) {
    return (
      <QuestionForm
        examId={examId}
        initial={question}
        onCancel={() => setEditing(false)}
        onSaved={() => { setEditing(false); onChanged(); }}
      />
    );
  }

  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-400">Q{index + 1}</span>
            <Badge>{question.type}</Badge>
            <Badge color="indigo">{question.marks} mark{question.marks > 1 ? "s" : ""}</Badge>
          </div>
          <p className="mt-1 font-medium">{question.text}</p>
          {question.type !== "short_answer" && (
            <ul className="mt-2 space-y-1 text-sm">
              {question.choices.map((c) => (
                <li key={c.id} className={c.is_correct ? "text-green-700" : "text-slate-600"}>
                  {c.is_correct ? "✓" : "○"} {c.text}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setEditing(true)}>Edit</Button>
          <Button variant="danger" onClick={() => del.mutate()}>Delete</Button>
        </div>
      </div>
    </div>
  );
}

function QuestionForm({ examId, initial, onCancel, onSaved }: {
  examId: number; initial: Question; onCancel: () => void; onSaved: () => void;
}) {
  const [q, setQ] = useState<Question>(initial);

  // Keep choices sensible when switching to/from true_false.
  useEffect(() => {
    if (q.type === "true_false" && q.choices.length !== 2) {
      setQ((prev) => ({
        ...prev,
        choices: [
          { text: "True", is_correct: true },
          { text: "False", is_correct: false },
        ],
      }));
    }
  }, [q.type]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        type: q.type,
        text: q.text,
        explanation: q.explanation ?? "",
        marks: q.marks,
        order: q.order,
        choices: q.type === "short_answer" ? [] : q.choices,
      };
      if (q.id) return (await api.put(`/questions/${q.id}/`, payload)).data;
      return (await api.post(`/exams/${examId}/questions/`, payload)).data;
    },
    onSuccess: onSaved,
  });

  const updateChoice = (idx: number, patch: Partial<{ text: string; is_correct: boolean }>) => {
    const choices = q.choices.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    // For single-answer types, enforce exactly one correct choice.
    if (patch.is_correct && (q.type === "mcq_single" || q.type === "true_false")) {
      choices.forEach((c, i) => (c.is_correct = i === idx));
    }
    setQ({ ...q, choices });
  };

  const isObjective = q.type !== "short_answer";

  return (
    <div className="rounded-md border-2 border-indigo-200 bg-indigo-50/40 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Question text</label>
          <textarea className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" rows={2}
            value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} />
        </div>
        <div className="space-y-2">
          <div>
            <label className="mb-1 block text-sm font-medium">Type</label>
            <select className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
              value={q.type} onChange={(e) => setQ({ ...q, type: e.target.value as QuestionType })}>
              {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Marks</label>
            <Input type="number" min={1} value={q.marks} onChange={(e) => setQ({ ...q, marks: Number(e.target.value) })} />
          </div>
        </div>
      </div>

      {isObjective && (
        <div className="mt-3">
          <label className="mb-1 block text-sm font-medium">
            Choices {q.type === "mcq_multi" ? "(check all correct)" : "(check the correct one)"}
          </label>
          <div className="space-y-2">
            {q.choices.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type={q.type === "mcq_multi" ? "checkbox" : "radio"}
                  name="correct-choice"
                  checked={!!c.is_correct}
                  onChange={(e) => updateChoice(i, { is_correct: e.target.checked })}
                />
                <Input value={c.text} placeholder={`Choice ${i + 1}`}
                  onChange={(e) => updateChoice(i, { text: e.target.value })}
                  disabled={q.type === "true_false"} />
                {q.type !== "true_false" && q.choices.length > 2 && (
                  <Button variant="ghost" onClick={() => setQ({ ...q, choices: q.choices.filter((_, j) => j !== i) })}>✕</Button>
                )}
              </div>
            ))}
          </div>
          {q.type !== "true_false" && (
            <Button variant="ghost" className="mt-2"
              onClick={() => setQ({ ...q, choices: [...q.choices, { text: "", is_correct: false }] })}>
              + Add choice
            </Button>
          )}
        </div>
      )}

      <div className="mt-3">
        <label className="mb-1 block text-sm font-medium">Explanation (shown on the result page)</label>
        <textarea className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" rows={2}
          value={q.explanation ?? ""} onChange={(e) => setQ({ ...q, explanation: e.target.value })} />
      </div>

      <div className="mt-4 flex gap-2">
        <Button onClick={() => save.mutate()} disabled={save.isPending || !q.text.trim()}>
          {save.isPending ? "Saving…" : "Save question"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
