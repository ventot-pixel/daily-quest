import { useEffect, useState } from "react";
import { Play, Square } from "lucide-react";
import { key } from "./v2/model";
import css from "./QuestTime.module.css";

export type Session = {
  quest: string;
  title: string;
  start: number;
  stop?: number;
};
type Plan = {
  timeStart?: string | null;
  timeEnd?: string | null;
  steps?: { duration?: number }[];
  subtasks?: { duration?: number }[];
};
function span(ms: number) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return [
    Math.floor(s / 3600) && Math.floor(s / 3600) + "h",
    Math.floor(s / 60) % 60 && (Math.floor(s / 60) % 60) + "m",
    (s % 60 || s === 0) && (s % 60) + "s",
  ]
    .filter(Boolean)
    .join(" ");
}
function clock(time: number) {
  return new Date(time).toLocaleTimeString("en-GB", { hour12: false });
}
export function totals(q: Plan) {
  const steps = q.subtasks || q.steps || [];
  const sum = steps.reduce((n, t) => n + (t.duration || 0), 0);
  const minutes = (t: string) =>
    Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const planned =
    q.timeStart && q.timeEnd
      ? (minutes(q.timeEnd) - minutes(q.timeStart) + 1440) % 1440
      : 0;
  return (
    [
      planned && span(planned * 60000) + " scheduled",
      sum && span(sum * 1000) + " timers",
    ]
      .filter(Boolean)
      .join(" · ") || "No duration set"
  );
}
function useCurrent(active: boolean) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return tick;
}
const elapsed = (sessions: Session[], now: number) =>
  sessions.reduce((sum, s) => sum + Math.max(0, (s.stop ?? now) - s.start), 0);
type Control = (session: Session) => void;
export function QuestTime({
  plan,
  entries,
  date,
  toggle,
}: {
  plan: Plan & { id: string; title: string };
  entries?: Session[];
  date: string;
  toggle?: Control;
}) {
  const rows = (entries || []).filter(
    (s) =>
      s.quest === plan.id &&
      (key(new Date(s.start)) === date ||
        (!s.stop && (!!toggle || date === key()))),
  );
  const live = rows.find((s) => !s.stop);
  const now = useCurrent(!!live);
  return (
    <div className={css.time}>
      <div>
        {totals(plan)
          .split(" · ")
          .map((line) => (
            <div key={line}>{line}</div>
          ))}
        {rows.length > 0 && (
          <div className={css.logged}>
            {live ? "Running · " : "Logged · "}
            {span(elapsed(rows, now))}
          </div>
        )}
      </div>
      {toggle && (
        <button
          type="button"
          className={live ? css.stop : css.start}
          aria-label={(live ? "Stop " : "Start ") + plan.title}
          onClick={() =>
            toggle(
              live || { quest: plan.id, title: plan.title, start: Date.now() },
            )
          }
        >
          {live ? (
            <Square size={12} fill="currentColor" />
          ) : (
            <Play size={12} fill="currentColor" />
          )}
          {live ? "Stop" : "Start"}
        </button>
      )}
    </div>
  );
}
export function TimeLog({
  entries = [],
  stop,
}: {
  entries?: Session[];
  stop?: Control;
}) {
  const [filter, set] = useState("");
  const items = entries
    .filter((s) => !filter || s.quest === filter)
    .sort((a, b) => b.start - a.start);
  const now = useCurrent(items.some((s) => !s.stop));
  const days = new Map<string, Session[]>();
  for (const s of items) {
    const d = key(new Date(s.start));
    if (!days.has(d)) days.set(d, []);
    days.get(d)!.push(s);
  }
  return (
    <div className={css.log}>
      {entries.length > 0 && (
        <select
          aria-label="Filter time log"
          value={filter}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">All quests</option>
          {Array.from(new Map(entries.map((s) => [s.quest, s.title]))).map(
            ([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ),
          )}
        </select>
      )}
      <p>
        {items.length
          ? span(elapsed(items, now)) +
            " total · " +
            items.length +
            (items.length === 1 ? " session" : " sessions")
          : "Tap Start on a quest on your iPhone to log your first session."}
      </p>
      {Array.from(days).map(([day, rows]) => (
        <section key={day}>
          <div className={css.day}>
            {day} · {span(elapsed(rows, now))}
          </div>
          {rows.map((s) => (
            <div key={s.quest + s.start} className={css.item}>
              <div>
                <b>{s.title}</b>
                <div>
                  {clock(s.start)} –{" "}
                  {s.stop
                    ? (key(new Date(s.stop)) !== day
                        ? key(new Date(s.stop)) + " "
                        : "") + clock(s.stop)
                    : "Running"}
                </div>
              </div>
              <strong>{span(elapsed([s], now))}</strong>
              {!s.stop && stop && (
                <button className={css.stop} onClick={() => stop(s)}>
                  Stop
                </button>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
