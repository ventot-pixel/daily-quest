import { type Quest, dt, key, shift, scheduled } from "../v2/model";
export type Slot = Pick<
  Quest,
  | "id"
  | "title"
  | "timeStart"
  | "timeEnd"
  | "category"
  | "priority"
  | "repeat"
  | "reminder"
> & { startDate: string } & import("./checklist").Details;
export function slot(q: Slot | Quest): Slot {
  const startDate =
    q.startDate || ("createdAt" in q ? q.createdAt.slice(0, 10) : "");
  const days =
    q.repeat.type === "custom" ? [...new Set(q.repeat.days)].sort() : undefined;
  return {
    id: q.id,
    title: q.title,
    timeStart: q.timeStart ?? null,
    timeEnd: q.timeEnd ?? null,
    category: q.category,
    priority: q.priority,
    repeat: { type: q.repeat.type, days },
    startDate,
    reminder: q.reminder ?? -1,
  };
}
export const asQuest = (s: Slot): Quest => ({
  ...s,
  createdAt: s.startDate + "T12:00:00Z",
  isActive: true,
  subtasks: [],
  notes: null,
});
export function scheduleText(qs: Quest[]) {
  return JSON.stringify({
    format: "DQ-week-1",
    slots: qs.filter((q) => q.isActive).map(slot),
  });
}
function check(v: Slot) {
  if (
    !v ||
    typeof v.id !== "string" ||
    !v.id ||
    v.id.length > 200 ||
    typeof v.title !== "string" ||
    !v.title.trim() ||
    v.title.length > 1000 ||
    typeof v.startDate !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(v.startDate) ||
    key(dt(v.startDate)) !== v.startDate ||
    ![v.timeStart, v.timeEnd].every(
      (t) =>
        t === null ||
        (typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)),
    ) ||
    !["work", "health", "fun"].includes(v.category) ||
    !["low", "medium", "high"].includes(v.priority) ||
    ![-1, 0, 5, 15, 30].includes(v.reminder ?? -1) ||
    !["daily", "weekdays", "custom", "one-time"].includes(v.repeat?.type) ||
    (v.repeat.type === "custom" &&
      (!Array.isArray(v.repeat.days) ||
        !v.repeat.days.length ||
        !v.repeat.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)))
  )
    throw Error("Invalid schedule. Copy it again from Daily Quest.");
  return slot(v);
}
export function parseWeek(text: string): Slot[] {
  const src = JSON.parse(text);
  if (
    src?.format !== "DQ-week-1" ||
    !Array.isArray(src.slots) ||
    src.slots.length > 2000
  )
    throw Error("Use Copy schedule on your phone first.");
  const a: Slot[] = src.slots.map(check);
  if (new Set(a.map((t) => t.id)).size !== a.length)
    throw Error("Duplicate tasks.");
  return a;
}
export const same = (a: Slot, b: Slot) =>
  JSON.stringify(slot(a)) === JSON.stringify(slot(b));
type Change =
  | { before: Slot | null; after: Slot }
  | { before: Slot; after: null };
export function diff(base: Slot[], draft: Slot[]): Change[] {
  const byId = new Map(base.map((q) => [q.id, q]));
  const edits: Change[] = draft.flatMap((q) => {
    const before = byId.get(q.id) || null;
    byId.delete(q.id);
    return before && same(q, before) ? [] : [{ before, after: q }];
  });
  for (const before of byId.values()) edits.push({ before, after: null });
  return edits;
}
export function changeText(changes: Change[]) {
  return JSON.stringify({ format: "DQ-edit-1", changes });
}
export function review(text: string, quests: Quest[]) {
  const src = JSON.parse(text);
  if (
    src?.format !== "DQ-edit-1" ||
    !Array.isArray(src.changes) ||
    !src.changes.length ||
    src.changes.length > 500
  )
    throw Error("Paste changes from the desktop editor.");
  const seen = new Set<string>();
  const changes: Change[] = src.changes.map((item: Change) => {
    const after = item.after === null ? null : check(item.after),
      before = item.before === null ? null : check(item.before);
    const id = after?.id ?? before?.id;
    if (!id || (before && before.id !== id))
      throw Error("Invalid quest change.");
    const current = quests.find((q) => q.id === id);
    if (
      seen.has(id) ||
      (before ? !current?.isActive || !same(slot(current), before) : !!current)
    )
      throw Error(
        "Schedule changed or already applied. Copy a fresh schedule to your computer.",
      );
    seen.add(id);
    if (!after && before) return { before, after: null };
    if (!after) throw Error("Missing quest.");
    return { before, after };
  });
  return changes;
}
export function apply(qs: Quest[], changes: Change[]) {
  const out = qs.slice();
  for (const change of changes) {
    const { after } = change;
    const id = (change.after ?? change.before).id;
    const i = out.findIndex((q) => q.id === id);
    if (!after) {
      if (i >= 0) out[i] = { ...out[i], isActive: false };
      continue;
    }
    if (i < 0) out.push(asQuest(after));
    else out[i] = { ...out[i], ...after };
  }
  return out;
}
export const timing = (s: Slot) =>
  [s.timeStart, s.timeEnd].filter(Boolean).join(" – ") || "Any time";
export const repeatLabel = (s: Slot) =>
  s.repeat.type === "custom"
    ? s.repeat.days
        ?.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d])
        .join(" ")
    : s.repeat.type;
export function describe(s: Slot) {
  return [
    s.title,
    timing(s),
    repeatLabel(s),
    s.startDate,
    s.category,
    s.priority,
    (s.reminder ?? -1) < 0
      ? "No reminder"
      : s.reminder
        ? s.reminder + " min before"
        : "At start",
  ].join(" · ");
}
export function minutes(t: string) {
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
}
export function layout(slots: Slot[], day: string) {
  const qs = slots.map(asQuest);
  const events = [-1, 0]
    .flatMap((offset) =>
      scheduled(qs, shift(day, offset)).flatMap((q) => {
        const a = slots.find((s) => s.id === q.id)!,
          from = a.timeStart
            ? minutes(a.timeStart)
            : a.timeEnd
              ? minutes(a.timeEnd)
              : 0;
        let to = a.timeEnd && a.timeStart ? minutes(a.timeEnd) : from + 30;
        if (to <= from) to += 1440;
        if (offset && to <= 1440) return [];
        const start = Math.max(0, from + offset * 1440),
          end = Math.min(1440, to + offset * 1440);
        return [
          {
            a,
            start,
            end,
            offset,
            lane: 0,
            cols: 1,
            overlap: false,
            timed: !!(a.timeStart || a.timeEnd),
          },
        ];
      }),
    )
    .sort((x, y) => x.start - y.start);
  let group: typeof events = [],
    edge = 0;
  for (const e of events.filter((t) => t.timed)) {
    if (e.start >= edge) group = [];
    const busy = group.filter((t) => Math.max(t.end, t.start + 30) > e.start);
    while (busy.some((t) => t.lane === e.lane)) e.lane++;
    for (const t of busy)
      if (
        t.end > e.start &&
        t.a.timeEnd &&
        t.a.timeStart &&
        e.a.timeEnd &&
        e.a.timeStart
      )
        e.overlap = t.overlap = true;
    group.push(e);
    edge = Math.max(edge, e.end, e.start + 30);
    const cols = Math.max(group[0].cols, e.lane + 1);
    for (const t of group) t.cols = cols;
  }
  return events;
}
