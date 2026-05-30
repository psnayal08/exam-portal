export type Role = "admin" | "teacher" | "student";

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  date_joined?: string;
}

export type QuestionType =
  | "mcq_single"
  | "mcq_multi"
  | "true_false"
  | "short_answer";

export interface Choice {
  id?: number;
  text: string;
  is_correct?: boolean;
  order?: number;
}

export interface Question {
  id?: number;
  type: QuestionType;
  text: string;
  explanation?: string;
  marks: number;
  order: number;
  choices: Choice[];
}

export interface Exam {
  id: number;
  title: string;
  description: string;
  owner?: number;
  owner_name?: string;
  duration_minutes: number;
  start_at: string | null;
  end_at: string | null;
  shuffle_questions: boolean;
  max_attempts: number;
  questions_per_attempt: number;
  pass_threshold: number;
  is_published: boolean;
  total_marks: number;
  question_count: number;
  questions?: Question[];
}

export interface StudentExam {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  start_at: string | null;
  end_at: string | null;
  max_attempts: number;
  questions_per_attempt: number;
  pass_threshold: number;
  total_marks: number;
  question_count: number;
}

export interface Attempt {
  id: number;
  exam: number;
  exam_title?: string;
  student?: number;
  student_name?: string;
  student_email?: string;
  started_at: string;
  submitted_at: string | null;
  status: "in_progress" | "submitted" | "auto_submitted" | "graded";
  score: number;
  total_marks?: number;
  integrity_score: number;
  needs_manual_review: boolean;
}

export interface ReviewChoice {
  id: number;
  text: string;
  is_correct: boolean;
  selected: boolean;
}

export interface ReviewItem {
  question_id: number;
  type: QuestionType;
  text: string;
  marks: number;
  explanation: string;
  is_correct: boolean | null;
  awarded_marks: number;
  text_answer: string;
  choices: ReviewChoice[];
}

export interface AttemptResult {
  id: number;
  exam: StudentExam;
  status: string;
  score: number;
  total_marks: number;
  percentage: number;
  passed: boolean;
  pass_threshold: number;
  integrity_score: number;
  needs_manual_review: boolean;
  submitted_at: string | null;
  review: ReviewItem[];
}

export interface LeaderboardEntry {
  rank: number;
  attempt_id: number;
  student_id: number;
  student_name: string;
  student_email: string;
  score: number;
  total_marks: number;
  percentage: number;
  passed: boolean;
  time_taken_seconds: number | null;
  submitted_at: string | null;
  is_me: boolean;
}

export interface Leaderboard {
  exam_id: number;
  exam_title: string;
  entry_count: number;
  entries: LeaderboardEntry[];
}

export interface OverallLeaderboardEntry {
  rank: number;
  student_id: number;
  student_name: string;
  student_email: string;
  total_score: number;
  total_marks: number;
  percentage: number;
  tests_taken: number;
  is_me: boolean;
}

export interface OverallLeaderboard {
  scope: Role;
  exam_count: number;
  entry_count: number;
  entries: OverallLeaderboardEntry[];
}

export interface LeaderboardExam {
  id: number;
  title: string;
}

export type ProctorEventType =
  | "tab_switch"
  | "blur"
  | "fullscreen_exit"
  | "no_face"
  | "multiple_faces"
  | "no_audio";

export interface ProctorEvent {
  id: number;
  event_type: ProctorEventType;
  severity: "low" | "medium" | "high";
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface ProctorSnapshot {
  id: number;
  image_url: string;
  captured_at: string;
  trigger: "periodic" | "event";
  linked_event: number | null;
}

export interface ProctorReport {
  attempt_id: number;
  student_name: string;
  student_email: string;
  exam_title: string;
  integrity_score: number;
  score: number;
  status: string;
  events: ProctorEvent[];
  snapshots: ProctorSnapshot[];
}
