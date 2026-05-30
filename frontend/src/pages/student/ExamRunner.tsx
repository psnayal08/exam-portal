import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Attempt, Question, StudentExam } from "../../api/types";
import { Badge, Button, Card, Spinner } from "../../components/ui";
import { useProctoring } from "../../proctoring/useProctoring";

type Phase =
  | "consent"
  | "device_check"
  | "starting"
  | "running"
  | "submitting"
  | "error";
type AnswerState = { selected: number[]; text: string };

function fmt(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export function ExamRunner() {
  const { examId } = useParams();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<Phase>("consent");
  const [exam, setExam] = useState<StudentExam | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, AnswerState>>({});
  const [remaining, setRemaining] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");

  // Pre-flight camera/mic acquired BEFORE the exam starts.
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [deviceError, setDeviceError] = useState("");
  const [requesting, setRequesting] = useState(false);
  const previewRef = useRef<HTMLVideoElement | null>(null);

  const submittedRef = useRef(false);
  const saveTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const proctor = useProctoring({
    attemptId: attempt?.id ?? 0,
    enabled: phase === "running" && !!attempt,
    stream: mediaStream,
  });

  const camLive = !!mediaStream && mediaStream.getVideoTracks().some((t) => t.readyState === "live");
  const micLive = !!mediaStream && mediaStream.getAudioTracks().some((t) => t.readyState === "live");
  const devicesReady = camLive && micLive;

  // ---- Step 1: acquire camera + mic (must succeed before the exam can start) ----
  const requestDevices = async () => {
    setDeviceError("");
    setRequesting(true);
    setPhase("device_check");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240 },
        audio: true,
      });
      const hasCam = stream.getVideoTracks().length > 0;
      const hasMic = stream.getAudioTracks().length > 0;
      if (!hasCam || !hasMic) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error("Both a camera and a microphone are required.");
      }
      setMediaStream(stream);
    } catch (e: any) {
      const name = e?.name;
      setDeviceError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Camera/microphone permission was denied. Please allow access and try again."
          : name === "NotFoundError"
          ? "No camera or microphone was found on this device."
          : e?.message || "Could not access camera and microphone."
      );
    } finally {
      setRequesting(false);
    }
  };

  // Attach the preview once the stream and the <video> element both exist.
  useEffect(() => {
    if (phase === "device_check" && previewRef.current && mediaStream) {
      previewRef.current.srcObject = mediaStream;
      previewRef.current.play().catch(() => {});
    }
  }, [phase, mediaStream]);

  // ---- Step 2: start the exam (only reachable once devices are live) ----
  const startExam = async () => {
    if (!devicesReady) return;
    setPhase("starting");
    try {
      const examResp = await api.get<StudentExam[]>("/exams/available/");
      const thisExam = examResp.data.find((e) => e.id === Number(examId));
      if (!thisExam) throw new Error("Exam not available.");
      setExam(thisExam);

      const startResp = await api.post<Attempt>("/attempts/start/", { exam: Number(examId) });
      setAttempt(startResp.data);

      // Fetch the frozen question subset chosen for THIS attempt (random 30).
      const qResp = await api.get<Question[]>(`/attempts/${startResp.data.id}/questions/`);
      setQuestions(qResp.data);

      // Compute remaining time from server start timestamp + duration.
      const started = new Date(startResp.data.started_at).getTime();
      const totalMs = thisExam.duration_minutes * 60 * 1000;
      const left = Math.max(0, Math.floor((started + totalMs - Date.now()) / 1000));
      setRemaining(left);

      await document.documentElement.requestFullscreen().catch(() => {});
      setPhase("running");
    } catch (e: any) {
      setErrorMsg(e?.response?.data?.detail || "Could not start the exam.");
      setPhase("error");
    }
  };

  // ---- Autosave a single answer (debounced) ----
  const saveAnswer = useCallback(
    (questionId: number, next: AnswerState) => {
      if (!attempt) return;
      clearTimeout(saveTimers.current[questionId]);
      saveTimers.current[questionId] = setTimeout(() => {
        api
          .post(`/attempts/${attempt.id}/answer/`, {
            question: questionId,
            selected_choices: next.selected,
            text_answer: next.text,
          })
          .catch(() => {});
      }, 600);
    },
    [attempt]
  );

  const update = (questionId: number, patch: Partial<AnswerState>, single = false) => {
    setAnswers((prev) => {
      const current = prev[questionId] ?? { selected: [], text: "" };
      const next = { ...current, ...patch };
      if (single && patch.selected) next.selected = patch.selected;
      saveAnswer(questionId, next);
      return { ...prev, [questionId]: next };
    });
  };

  // ---- Submit ----
  const submit = useCallback(
    async (auto: boolean) => {
      if (!attempt || submittedRef.current) return;
      submittedRef.current = true;
      setPhase("submitting");
      try {
        await api.post(`/attempts/${attempt.id}/submit/`, { auto_submitted: auto });
      } catch {
        /* ignore */
      }
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      navigate(`/student/attempts/${attempt.id}/result`);
    },
    [attempt, navigate]
  );

  // ---- Countdown timer ----
  useEffect(() => {
    if (phase !== "running") return;
    if (remaining <= 0) {
      submit(true);
      return;
    }
    const id = setInterval(() => setRemaining((r) => r - 1), 1000);
    return () => clearInterval(id);
  }, [phase, remaining, submit]);

  const answeredCount = useMemo(
    () => Object.values(answers).filter((a) => a.selected.length > 0 || a.text.trim()).length,
    [answers]
  );

  // Release the camera/mic when leaving the exam (this component owns the stream).
  useEffect(() => {
    return () => {
      mediaStream?.getTracks().forEach((t) => t.stop());
    };
  }, [mediaStream]);

  // ===== Render =====
  if (phase === "consent") {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <Card className="max-w-lg">
          <h1 className="mb-2 text-2xl font-bold">Proctored Exam — Consent</h1>
          <p className="mb-4 text-sm text-slate-600">
            This exam is monitored. By starting, you consent to:
          </p>
          <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>Webcam snapshots captured periodically and when irregularities are detected.</li>
            <li>Microphone activity monitoring.</li>
            <li>Detection of tab switches and leaving fullscreen.</li>
          </ul>
          <p className="mb-4 text-sm text-slate-500">
            The exam opens in fullscreen. Leaving fullscreen or switching tabs is recorded and
            affects your integrity score.
          </p>
          <p className="mb-4 text-sm text-slate-500">
            The next step will ask for camera and microphone access. The exam cannot begin
            until both are enabled.
          </p>
          <div className="flex gap-2">
            <Button onClick={requestDevices}>I consent — enable camera &amp; mic</Button>
            <Button variant="ghost" onClick={() => navigate("/student")}>Cancel</Button>
          </div>
        </Card>
      </div>
    );
  }

  if (phase === "device_check") {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <Card className="w-full max-w-lg">
          <h1 className="mb-1 text-2xl font-bold">Camera &amp; microphone check</h1>
          <p className="mb-4 text-sm text-slate-500">
            Your camera and microphone must be active before the exam can start.
          </p>

          <div className="mb-4 overflow-hidden rounded-md border border-slate-200 bg-slate-900">
            <video ref={previewRef} muted playsInline className="aspect-video w-full object-cover" />
          </div>

          <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
            <DeviceStatus label="Camera" live={camLive} />
            <DeviceStatus label="Microphone" live={micLive} />
          </div>

          {deviceError && (
            <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{deviceError}</p>
          )}

          <div className="flex gap-2">
            <Button onClick={startExam} disabled={!devicesReady}>
              {devicesReady ? "Start exam" : "Waiting for camera & mic…"}
            </Button>
            {!devicesReady && (
              <Button variant="secondary" onClick={requestDevices} disabled={requesting}>
                {requesting ? "Requesting…" : "Retry / grant access"}
              </Button>
            )}
            <Button variant="ghost" onClick={() => navigate("/student")}>Cancel</Button>
          </div>
        </Card>
      </div>
    );
  }

  if (phase === "starting" || phase === "submitting") {
    return <Spinner label={phase === "submitting" ? "Submitting…" : "Starting exam…"} />;
  }

  if (phase === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <Card className="max-w-md">
          <h1 className="mb-2 text-xl font-bold text-red-600">Unable to start</h1>
          <p className="mb-4 text-sm text-slate-600">{errorMsg}</p>
          <Button onClick={() => navigate("/student")}>Back to dashboard</Button>
        </Card>
      </div>
    );
  }

  // running
  const lowTime = remaining < 60;
  return (
    <div className="min-h-screen bg-slate-50">
      {/* Sticky exam bar */}
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div>
            <h1 className="font-semibold">{exam?.title}</h1>
            <p className="text-xs text-slate-500">
              {answeredCount}/{questions.length} answered
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ProctorWidget proctor={proctor} />
            <div className={`rounded-md px-3 py-1.5 font-mono text-lg font-bold ${lowTime ? "bg-red-100 text-red-700" : "bg-slate-100"}`}>
              {fmt(remaining)}
            </div>
            <Button onClick={() => submit(false)}>Submit</Button>
          </div>
        </div>
      </div>

      {proctor.error && (
        <div className="mx-auto mt-3 max-w-4xl rounded-md bg-red-50 px-4 py-2 text-sm text-red-700">
          {proctor.error}
        </div>
      )}

      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {questions.map((q, i) => (
          <Card key={q.id}>
            <div className="mb-2 flex items-center gap-2">
              <span className="text-sm font-medium text-slate-400">Q{i + 1}</span>
              <Badge color="indigo">{q.marks} mark{q.marks > 1 ? "s" : ""}</Badge>
            </div>
            <p className="mb-3 font-medium">{q.text}</p>

            {q.type === "short_answer" ? (
              <textarea
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                rows={3}
                placeholder="Your answer…"
                value={answers[q.id!]?.text ?? ""}
                onChange={(e) => update(q.id!, { text: e.target.value })}
              />
            ) : (
              <div className="space-y-2">
                {q.choices.map((c) => {
                  const sel = answers[q.id!]?.selected ?? [];
                  const checked = sel.includes(c.id!);
                  const multi = q.type === "mcq_multi";
                  return (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-3 py-2 hover:bg-slate-50">
                      <input
                        type={multi ? "checkbox" : "radio"}
                        name={`q-${q.id}`}
                        checked={checked}
                        onChange={(e) => {
                          if (multi) {
                            const next = e.target.checked
                              ? [...sel, c.id!]
                              : sel.filter((x) => x !== c.id);
                            update(q.id!, { selected: next });
                          } else {
                            update(q.id!, { selected: [c.id!] }, true);
                          }
                        }}
                      />
                      <span className="text-sm">{c.text}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </Card>
        ))}

        <div className="flex justify-end pb-12">
          <Button onClick={() => submit(false)}>Submit exam</Button>
        </div>
      </div>
    </div>
  );
}

function DeviceStatus({ label, live }: { label: string; live: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${live ? "bg-green-500" : "bg-slate-300"}`} />
      <span className="font-medium">{label}</span>
      <span className={`ml-auto text-xs ${live ? "text-green-600" : "text-slate-400"}`}>
        {live ? "ready" : "waiting"}
      </span>
    </div>
  );
}

function ProctorWidget({ proctor }: { proctor: ReturnType<typeof useProctoring> }) {
  return (
    <div className="flex items-center gap-2">
      <video
        ref={proctor.videoRef}
        muted
        playsInline
        className="h-12 w-16 rounded border border-slate-300 bg-slate-900 object-cover"
      />
      <div className="text-xs">
        <div className="flex items-center gap-1">
          <span className={`inline-block h-2 w-2 rounded-full ${proctor.ready ? "bg-green-500" : "bg-amber-500"}`} />
          {proctor.ready ? "Monitoring" : "Starting…"}
        </div>
        <div className="text-slate-400">flags: {proctor.eventCount}</div>
      </div>
    </div>
  );
}
