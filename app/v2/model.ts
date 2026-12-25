import type {
  Task,
  DayRecord,
  DayTask,
  UserProfile,
  PinnedDate,
  Subtask,
  UserStats,
} from "@/types";
import { moves, plans, names, times } from "./exercises";

export type Step = Subtask & {
  time?: string;
  duration?: number;
  alert?: boolean;
  move?: number;
};
export type Quest = Omit<Task, "subtasks"> & {
  subtasks: Step[];
  startDate?: string;
  reminder?: number;
  plan?: number;
};
export type Health = {
  kg?: number;
  waist?: number;
  water?: number;
  habits?: string[];
  sets?: Record<string, number>;
};
export type Data = {
  tasks: Quest[];
  history: Record<string, DayRecord>;
  sessions?: import("../QuestTime").Session[];
  profile: UserProfile;
  pinnedDates: PinnedDate[];
  stats: UserStats;
  health: Record<string, Health>;
  goal?: number;
  shortcut?: boolean;
  updated?: number;
};
export const pad = (n: number) => String(n).padStart(2, "0");
export function key(d = new Date()) {
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
}
export const dt = (s: string) => new Date(s + "T12:00:00");
export function shift(s: string, n: number) {
  const d = dt(s);
  d.setDate(d.getDate() + n);
  return key(d);
}
export const weekday = (s: string) => (dt(s).getDay() + 6) % 7;
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const uid = () => crypto.randomUUID();
export function occurs(q: Quest, s: string) {
  if (!q.isActive) return false;
  const start = q.startDate || q.createdAt.slice(0, 10);
  if (s < start) return false;
  const day = dt(s).getDay();
  switch (q.repeat.type) {
    case "daily":
      return true;
    case "weekdays":
      return day > 0 && day < 6;
    case "custom":
      return !!q.repeat.days?.includes(day);
    default:
      return start === s;
  }
}
export const scheduled = (qs: Quest[], s: string) =>
  qs
    .filter((q) => occurs(q, s))
    .sort((a, b) => (a.timeStart || "99").localeCompare(b.timeStart || "99"));
export function blank(q: Quest): DayTask {
  return {
    taskId: q.id,
    status: null,
    honestCheck: false,
    completedAt: null,
    subtaskCompletions: {},
  };
}
export const count = (r: DayTask, q: Quest) =>
  r.status === "completed"
    ? q.subtasks.length
    : q.subtasks.filter((t) => r.subtaskCompletions?.[t.id]).length;
export function fraction(q: Quest, r: DayTask) {
  return r.status === "completed"
    ? 1
    : count(r, q) / (q.subtasks.length || 1) ||
        (r.status === "partial" ? 0.5 : 0);
}
export function setup(n: number, date: string): Quest {
  const id = uid();
  return {
    id,
    title: names[n],
    notes: null,
    category: "health",
    priority: "medium",
    plan: n,
    subtasks: [0, ...plans[n]].map((move) => ({
      id: uid(),
      title: move ? moves[move][0] : "Warm-up",
      move,
      completed: false,
    })),
    timeStart: n === 5 ? "14:00" : "10:30",
    timeEnd: n === 5 ? "14:35" : "10:" + pad(30 + times[n]),
    repeat: { type: "custom", days: [(n + 1) % 7] },
    createdAt: new Date().toISOString(),
    startDate: date,
    isActive: true,
  };
}
export const storageKey = "daily-quest-v2";
export function migrate(raw: string): Data {
  const old = JSON.parse(raw).state as Data;
  if (
    !old?.profile?.onboardingComplete ||
    !Array.isArray(old.tasks) ||
    !old.history
  )
    throw Error("Open the original app and finish setup first.");
  return {
    ...old,
    pinnedDates: old.pinnedDates || [],
    health: {},
    tasks: old.tasks.map((q) => ({ ...q, subtasks: q.subtasks || [] })),
  };
}
export function updateRecord(
  data: Data,
  date: string,
  q: Quest,
  action: string,
) {
  const previous = data.history[date]?.tasks || [];
  const tasks = scheduled(data.tasks, date).map((item) => {
    const r = previous.find((t) => t.taskId === item.id) ?? blank(item);
    if (item.id !== q.id) return r;
    const done = r.status === "completed";
    let checks: Record<string, boolean> = Object.fromEntries(
      q.subtasks.map((t) => [t.id, done || !!r.subtaskCompletions?.[t.id]]),
    );
    let status: DayTask["status"] = null;
    if (action === "all" || action === "reset") {
      status = action === "all" ? "completed" : null;
      checks = Object.fromEntries(
        q.subtasks.map((t) => [t.id, action === "all"]),
      );
    } else if (action === "partial") status = "partial";
    else {
      checks[action] = !checks[action];
      const n = Object.values(checks).filter(Boolean).length;
      status = n === q.subtasks.length ? "completed" : n ? "partial" : null;
    }
    return {
      ...r,
      status,
      subtaskCompletions: checks,
      completedAt: status ? new Date().toISOString() : null,
      honestCheck: action === "all" || action === "partial",
    };
  });
  return {
    ...data,
    history: {
      ...data.history,
      [date]: {
        date,
        tasks,
        perfectDay:
          tasks.length > 0 && tasks.every((t) => t.status === "completed"),
      },
    },
  };
}
export function overlap(a: Quest, b: Quest) {
  const x = a.timeStart,
    y = a.timeEnd,
    u = b.timeStart,
    v = b.timeEnd;
  if (!x || !y || !u || !v) return false;
  return x < (v < u ? "24:00" : v) && u < (y < x ? "24:00" : y);
}

// Keep existing checkmarks by stable step ID as the schedule changes.
export function revise(data: Data, tasks: Quest[], date: string): Data {
  const rows = scheduled(tasks, date).map((q) => {
    const old = data.history[date]?.tasks.find((r) => r.taskId === q.id);
    if (!old) return blank(q);
    const prior = data.tasks.find((t) => t.id === q.id);
    if (!prior || prior === q) return old;
    const checks = Object.fromEntries(
      q.subtasks.map((t) => [
        t.id,
        prior.subtasks.some((s) => s.id === t.id) &&
          (old.status === "completed" || !!old.subtaskCompletions?.[t.id]),
      ]),
    );
    const n = Object.values(checks).filter(Boolean).length;
    const status: DayTask["status"] = !q.subtasks.length
      ? old.status
      : n === q.subtasks.length
        ? "completed"
        : n
          ? "partial"
          : old.status === "completed"
            ? null
            : old.status;
    return {
      ...old,
      status,
      subtaskCompletions: checks,
      completedAt: status ? old.completedAt : null,
    };
  });
  return {
    ...data,
    tasks,
    history: {
      ...data.history,
      [date]: {
        date,
        tasks: rows,
        perfectDay:
          !!rows.length && rows.every((r) => r.status === "completed"),
      },
    },
  };
}
