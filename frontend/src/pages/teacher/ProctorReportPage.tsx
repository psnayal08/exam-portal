import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { ProctorReport } from "../../api/types";
import { Badge, Button, Card, Spinner } from "../../components/ui";

const EVENT_LABELS: Record<string, string> = {
  tab_switch: "Tab switch",
  blur: "Window lost focus",
  fullscreen_exit: "Exited fullscreen",
  no_face: "No face detected",
  multiple_faces: "Multiple faces",
  no_audio: "No audio",
};

function severityColor(sev: string) {
  return sev === "high" ? "red" : sev === "medium" ? "amber" : "slate";
}

export function ProctorReportPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["proctor-report", attemptId],
    queryFn: async () => (await api.get<ProctorReport>(`/proctoring/${attemptId}/report/`)).data,
  });

  if (isLoading || !data) return <Spinner />;

  const integrityColor = data.integrity_score >= 85 ? "green" : data.integrity_score >= 60 ? "amber" : "red";

  return (
    <div className="space-y-6">
      <Button variant="ghost" onClick={() => navigate(-1)}>← Back</Button>

      <Card>
        <h1 className="text-2xl font-bold">{data.student_name || data.student_email}</h1>
        <p className="text-slate-500">{data.exam_title}</p>
        <div className="mt-3 flex items-center gap-6">
          <div>
            <p className="text-xs text-slate-400">Integrity score</p>
            <Badge color={integrityColor}>{data.integrity_score}%</Badge>
          </div>
          <div>
            <p className="text-xs text-slate-400">Exam score</p>
            <p className="font-bold">{data.score}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Flags</p>
            <p className="font-bold">{data.events.length}</p>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-semibold">Event timeline</h2>
        {data.events.length === 0 ? (
          <p className="text-sm text-slate-500">No integrity events recorded. 🎉</p>
        ) : (
          <ul className="space-y-2">
            {data.events.map((e) => (
              <li key={e.id} className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm">
                <span className="flex items-center gap-2">
                  <Badge color={severityColor(e.severity)}>{e.severity}</Badge>
                  {EVENT_LABELS[e.event_type] ?? e.event_type}
                </span>
                <span className="text-slate-400">{new Date(e.timestamp).toLocaleTimeString()}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-semibold">Webcam snapshots ({data.snapshots.length})</h2>
        {data.snapshots.length === 0 ? (
          <p className="text-sm text-slate-500">No snapshots captured.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {data.snapshots.map((s) => (
              <figure key={s.id} className="overflow-hidden rounded-md border border-slate-200">
                <img src={s.image_url} alt="snapshot" className="aspect-video w-full object-cover" />
                <figcaption className="flex items-center justify-between p-1.5 text-xs text-slate-500">
                  <Badge color={s.trigger === "event" ? "red" : "slate"}>{s.trigger}</Badge>
                  {new Date(s.captured_at).toLocaleTimeString()}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
