import { type Data, key, shift, range, scheduled, blank } from "../v2/model";
import type { DayTask } from "@/types";
import { type Slot, slot, asQuest, parseWeek } from "./transfer";

export type StepInfo = {
  id: string;
  title: string;
  time?: string;
  duration?: number;
  alert?: boolean;
};
export type Mark = {
  status: DayTask["status"];
  done: string[];
  at: string | null;
  honest: boolean;
};
export type Details = {
  sessions?: import("../QuestTime").Session[];
  steps?: StepInfo[];
  log?: Record<string, Mark>;
};
const week = (today: string) => range(7).map((i) => shift(today, i - 6));
function checkedStep(s: StepInfo): StepInfo {
  if (
    !s ||
    typeof s.id !== "string" ||
    !s.id ||
    typeof s.title !== "string" ||
    !s.title.trim() ||
    (s.duration !== undefined &&
      (!Number.isInteger(s.duration) ||
        s.duration < 1 ||
        s.duration > 59999)) ||
    (s.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time))
  )
    throw Error("Check subquest names and times.");
  return step(s);
}
function step(s: StepInfo): StepInfo {
  return {
    id: s.id,
    title: s.title,
    time: s.time || undefined,
    duration: s.duration,
    alert: s.alert || undefined,
  };
}
export function parseSync(text: string) {
  const slots = parseWeek(text);
  const raw = JSON.parse(text).slots as Slot[];
  return slots.map((s, i) => {
    const { steps, log, sessions } = raw[i];
    if (
      sessions !== undefined &&
      (!Array.isArray(sessions) ||
        sessions.some(
          (r) =>
            !r ||
            r.quest !== s.id ||
            typeof r.title !== "string" ||
            !Number.isSafeInteger(r.start) ||
            r.start < 0 ||
            r.start > 8640000000000000 ||
            (r.stop !== undefined &&
              (!Number.isSafeInteger(r.stop) ||
                r.stop < r.start ||
                r.stop > 8640000000000000)),
        ))
    )
      throw Error("Invalid quest time log.");
    if (!steps) return s;
    const list = steps.map(checkedStep);
    if (new Set(list.map((t) => t.id)).size !== list.length)
      throw Error("Duplicate subquest.");
    const entries: Record<string, Mark> = {};
    for (const [d, m] of Object.entries(log || {})) {
      if (
        !/^\d{4}-\d\d-\d\d$/.test(d) ||
        !["completed", "partial", "skipped"].includes(m.status || "") ||
        !Array.isArray(m.done) ||
        !m.done.every((x) => typeof x === "string") ||
        !(m.at === null || typeof m.at === "string")
      )
        throw Error("Invalid progress record.");
      entries[d] = {
        status: m.status,
        done: m.done,
        at: m.at,
        honest: !!m.honest,
      };
    }
    return { ...s, steps: list, log: entries, sessions };
  });
}
export function project(data: Data, today: string): Slot[] {
  const dates = week(today);
  return data.tasks
    .filter((q) => q.isActive)
    .map((q) => {
      const log: Record<string, Mark> = {};
      for (const d of dates) {
        const r = data.history[d]?.tasks.find((t) => t.taskId === q.id);
        if (r?.status)
          log[d] = {
            status: r.status,
            done:
              r.status === "completed"
                ? q.subtasks.map((t) => t.id)
                : q.subtasks
                    .filter((t) => r.subtaskCompletions?.[t.id])
                    .map((t) => t.id),
            at: r.completedAt || null,
            honest: !!r.honestCheck,
          };
      }
      const recent = (data.sessions || []).filter(
        (s) =>
          s.quest === q.id &&
          (!s.stop || dates.includes(key(new Date(s.start)))),
      );
      return {
        ...slot(q),
        steps: q.subtasks.map(step),
        log,
        sessions: recent.length ? recent : undefined,
      };
    });
}
export function receiveWeek(data: Data, next: Slot[], today: string) {
  const byId = new Map(next.map((s) => [s.id, s]));
  const tasks = data.tasks.map((q) => {
    const s = byId.get(q.id);
    if (!s) return q.isActive ? { ...q, isActive: false } : q;
    byId.delete(q.id);
    return {
      ...q,
      ...slot(s),
      isActive: true,
      subtasks:
        s.steps?.map((t) => ({
          completed: false,
          ...q.subtasks.find((v) => v.id === t.id),
          ...step(t),
        })) ?? q.subtasks,
    };
  });
  for (const s of byId.values())
    tasks.push({
      ...asQuest(slot(s)),
      subtasks: (s.steps || []).map((t) => ({ ...step(t), completed: false })),
    });
  const history = { ...data.history };
  const current = new Map(project(data, today).map((s) => [s.id, s]));
  for (const d of week(today)) {
    const before = history[d];
    const rows = [...(before?.tasks || [])];
    let changed = false;
    for (const s of next) {
      if (!s.steps) continue;
      const m = s.log?.[d],
        prev = current.get(s.id)?.log?.[d];
      if (JSON.stringify(m) === JSON.stringify(prev)) continue;
      const i = rows.findIndex((r) => r.taskId === s.id);
      const row: DayTask = {
        taskId: s.id,
        status: m?.status ?? null,
        subtaskCompletions: Object.fromEntries(
          s.steps.map((t) => [t.id, !!m?.done.includes(t.id)]),
        ),
        completedAt: m?.at ?? null,
        honestCheck: !!m?.honest,
      };
      if (i < 0) rows.push(row);
      else rows[i] = row;
      changed = true;
    }
    if (changed || (d === today && before)) {
      const due = scheduled(tasks, d);
      for (const q of due)
        if (!rows.some((t) => t.taskId === q.id)) rows.push(blank(q));
      history[d] = {
        ...before,
        date: d,
        tasks: rows,
        perfectDay:
          !!due.length &&
          due.every((q) =>
            rows.some((t) => t.taskId === q.id && t.status === "completed"),
          ),
      };
    }
  }
  return { ...data, tasks, history };
}
