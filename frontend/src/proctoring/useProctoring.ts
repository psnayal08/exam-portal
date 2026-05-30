import { useCallback, useEffect, useRef, useState } from "react";
import * as faceapi from "face-api.js";
import { api } from "../api/client";
import type { ProctorEventType } from "../api/types";

interface ProctoringOptions {
  attemptId: number;
  enabled: boolean;
  /** Pre-acquired camera/mic stream. When provided, the hook reuses it
   *  instead of calling getUserMedia (so the device prompt happens up front). */
  stream?: MediaStream | null;
  snapshotIntervalMs?: number;
  faceCheckIntervalMs?: number;
}

interface ProctoringState {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  ready: boolean;
  error: string | null;
  eventCount: number;
  faceModelLoaded: boolean;
  lastFlag: string | null;
}

const SEVERITY: Record<ProctorEventType, "low" | "medium" | "high"> = {
  tab_switch: "high",
  blur: "medium",
  fullscreen_exit: "high",
  no_face: "medium",
  multiple_faces: "high",
  no_audio: "low",
};

// How many consecutive failing checks before we flag (debounce noise).
const NO_FACE_THRESHOLD = 3;
// Minimum gap between repeats of the same event type (ms).
const EVENT_COOLDOWN_MS = 15000;

export function useProctoring({
  attemptId,
  enabled,
  stream: externalStream = null,
  snapshotIntervalMs = 30000,
  faceCheckIntervalMs = 4000,
}: ProctoringOptions): ProctoringState {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ownsStreamRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const lastEventAt = useRef<Record<string, number>>({});
  const noFaceStreak = useRef(0);
  const silenceStreak = useRef(0);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eventCount, setEventCount] = useState(0);
  const [faceModelLoaded, setFaceModelLoaded] = useState(false);
  const [lastFlag, setLastFlag] = useState<string | null>(null);

  // Capture a JPEG snapshot from the current video frame and upload it.
  const captureSnapshot = useCallback(
    async (trigger: "periodic" | "event", linkedEvent?: number) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      canvas.width = video.videoWidth || 320;
      canvas.height = video.videoHeight || 240;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob: Blob | null = await new Promise((res) =>
        canvas.toBlob((b) => res(b), "image/jpeg", 0.7)
      );
      if (!blob) return;
      const form = new FormData();
      form.append("image", blob, `snap_${Date.now()}.jpg`);
      form.append("trigger", trigger);
      if (linkedEvent) form.append("linked_event", String(linkedEvent));
      try {
        await api.post(`/proctoring/${attemptId}/snapshot/`, form);
      } catch {
        /* best-effort; ignore upload failures */
      }
    },
    [attemptId]
  );

  // Record a proctoring event (cooldown-limited) and capture an event snapshot.
  const recordEvent = useCallback(
    async (type: ProctorEventType, metadata: Record<string, unknown> = {}) => {
      const now = Date.now();
      if (now - (lastEventAt.current[type] ?? 0) < EVENT_COOLDOWN_MS) return;
      lastEventAt.current[type] = now;
      setLastFlag(type);
      try {
        const { data } = await api.post(`/proctoring/${attemptId}/event/`, {
          event_type: type,
          severity: SEVERITY[type],
          metadata,
        });
        setEventCount((c) => c + 1);
        captureSnapshot("event", data?.id);
      } catch {
        /* ignore */
      }
    },
    [attemptId, captureSnapshot]
  );

  // --- Setup: camera/mic + face model ---
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    canvasRef.current = document.createElement("canvas");

    (async () => {
      try {
        // Reuse the stream acquired during the pre-flight device check; only
        // fall back to requesting one if none was handed in.
        let stream = externalStream;
        if (!stream) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 320, height: 240 },
            audio: true,
          });
          ownsStreamRef.current = true;
        }
        if (cancelled) {
          if (ownsStreamRef.current) stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        // Audio analyser for silence detection.
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          const audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          audioCtxRef.current = audioCtx;
          analyserRef.current = analyser;
        } catch {
          /* audio analysis optional */
        }

        // Load face-api tiny detector from /models (graceful if absent).
        try {
          await faceapi.nets.tinyFaceDetector.loadFromUri("/models");
          if (!cancelled) setFaceModelLoaded(true);
        } catch {
          if (!cancelled) setFaceModelLoaded(false);
        }

        if (!cancelled) {
          setReady(true);
          captureSnapshot("periodic");
        }
      } catch (err) {
        if (!cancelled) setError("Camera/microphone access is required to take this exam.");
      }
    })();

    return () => {
      cancelled = true;
      // Only stop tracks we created; an externally-supplied stream is owned
      // by the caller (ExamRunner) and stopped there.
      if (ownsStreamRef.current) {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      }
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [enabled, externalStream, captureSnapshot]);

  // --- Periodic snapshots ---
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => captureSnapshot("periodic"), snapshotIntervalMs);
    return () => clearInterval(id);
  }, [ready, snapshotIntervalMs, captureSnapshot]);

  // --- Face detection loop ---
  useEffect(() => {
    if (!ready || !faceModelLoaded) return;
    const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 });
    const id = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      try {
        const detections = await faceapi.detectAllFaces(video, opts);
        if (detections.length === 0) {
          noFaceStreak.current += 1;
          if (noFaceStreak.current >= NO_FACE_THRESHOLD) {
            recordEvent("no_face");
            noFaceStreak.current = 0;
          }
        } else {
          noFaceStreak.current = 0;
          if (detections.length > 1) recordEvent("multiple_faces", { count: detections.length });
        }
      } catch {
        /* ignore detection errors */
      }
    }, faceCheckIntervalMs);
    return () => clearInterval(id);
  }, [ready, faceModelLoaded, faceCheckIntervalMs, recordEvent]);

  // --- Audio silence loop ---
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      const analyser = analyserRef.current;
      if (!analyser) return;
      const buf = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(buf);
      // RMS around the 128 midpoint.
      let sum = 0;
      for (const v of buf) sum += (v - 128) * (v - 128);
      const rms = Math.sqrt(sum / buf.length);
      if (rms < 2) {
        silenceStreak.current += 1;
        if (silenceStreak.current >= 6) {
          recordEvent("no_audio");
          silenceStreak.current = 0;
        }
      } else {
        silenceStreak.current = 0;
      }
    }, 5000);
    return () => clearInterval(id);
  }, [ready, recordEvent]);

  // --- Focus / fullscreen listeners ---
  useEffect(() => {
    if (!ready) return;
    const onVisibility = () => {
      if (document.hidden) recordEvent("tab_switch");
    };
    const onBlur = () => recordEvent("blur");
    const onFullscreen = () => {
      if (!document.fullscreenElement) recordEvent("fullscreen_exit");
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [ready, recordEvent]);

  return { videoRef, ready, error, eventCount, faceModelLoaded, lastFlag };
}
