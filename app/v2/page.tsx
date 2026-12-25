"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Sun,
  CalendarDays,
  Dumbbell,
  ChartNoAxesColumn,
  UserRound,
  Flame,
  Bell,
  Pencil,
  ChevronDown,
  ChevronRight,
  Timer,
  Droplets,
  Play,
} from "lucide-react";
import { calculateCurrentStreak, calculateBestStreak } from "@/utils/streaks";
import { days, names, warm, moves } from "./exercises";
import {
  Data,
  Health,
  Quest,
  key,
  dt,
  shift,
  weekday,
  range,
  scheduled,
  blank,
  count,
  fraction,
  setup,
  storageKey,
  migrate,
  revise,
  updateRecord,
  uid,
  pad,
} from "./model";
import { Clock, Dot, Editor, Pager, Seg, Sheet, Strip } from "./widgets";
import { media, Pack, readPack } from "./media";
import "./quest.css";
import { useScheduleSync } from "../schedule/sync";
import { project, receiveWeek } from "../schedule/checklist";
import { StepTimer } from "../StepTimer";
import { Library, Guide, useLibrary } from "../Guide";
import { QuestTime, TimeLog, type Session } from "../QuestTime";
import Transfer from "./Transfer";

const tabs = ["Today", "Calendar", "Fitness", "Progress", "Me"],
  icons = [Sun, CalendarDays, Dumbbell, ChartNoAxesColumn, UserRound];
const habits = [
  "Water instead of soda",
  "Protein with meals",
  "Vegetables at lunch and dinner",
  "Choose whole grains",
  "Wind down before bed",
];
const format = (
  d: string,
  opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) => dt(d).toLocaleDateString("en-US", opts);
const color = { health: "var(--pink)", work: "var(--blue)", fun: "#bc88f6" };
const clockText = (q: Quest) =>
  [q.timeStart, q.timeEnd].filter(Boolean).join(" – ") || "Any time";
const bar = (n: number) => (
  <div className="bar">
    <div style={{ width: Math.min(100, n) + "%" }} />
  </div>
);
type Dialog =
  | "editor"
  | "honest"
  | "exercise"
  | "focus"
  | "body"
  | "photos"
  | "pins"
  | "pack"
  | "classic"
  | "transfer"
  | "settings";
type Photo = { date: string; src: string };
export default function QuestPage() {
  const [initial, init] = useState<Data>(),
    [error, fail] = useState("");
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) init(JSON.parse(saved));
        else {
          const raw = localStorage.getItem("daily-quest-store");
          if (!raw) {
            fail(
              "No existing profile in this browser. Open Daily Quest from your usual home-screen icon or finish setup first.",
            );
            return;
          }
          const copy = migrate(raw);
          localStorage.setItem(storageKey, JSON.stringify(copy));
          init(copy);
        }
        localStorage.setItem("dq-active", "2");
      } catch {
        fail(
          "Could not load your saved quests. Check available storage. Your original data is unchanged.",
        );
      }
    });
  }, []);
  if (!initial)
    return (
      <div style={{ padding: "80px 24px" }}>
        {error || "Opening Daily Quest…"}
        {error && (
          <p>
            <a href="/today?classic=1">Open original app</a>
          </p>
        )}
      </div>
    );
  return <App initial={initial} />;
}
function App({ initial }: { initial: Data }) {
  const [db, set] = useState(initial),
    [today, setToday] = useState(() => key()),
    [date, pick] = useState(today),
    [tab, tabTo] = useState(0),
    [mode, modeTo] = useState(0),
    [expanded, expand] = useState(""),
    [modal, show] = useState<Dialog>(),
    [selected, select] = useState<Quest>(),
    [notice, setNotice] = useState<{ text: string; transient: boolean }>(),
    [personalPack, setPack] = useState<Pack>({}),
    [photos, setPhotos] = useState<Photo[]>([]),
    [index, at] = useState(0),
    [warmIndex, warming] = useState(0),
    [focus, focusTo] = useState(0);
  function say(text: string, transient = false) {
    setNotice({ text, transient });
  }
  useEffect(() => {
    if (!notice?.transient) return;
    const timeout = window.setTimeout(() => {
      setNotice((current) => (current === notice ? undefined : current));
    }, 2500);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const last = useRef("");
  const profile = db.profile,
    history = db.history,
    qs = scheduled(db.tasks, date),
    now = date === today,
    health = db.health[today] || {},
    record = history[date],
    daily = record?.tasks || [],
    plan = qs.find((q) => q.plan !== undefined);
  const get = (q: Quest) => daily.find((t) => t.taskId === q.id) || blank(q);
  function commit(next: Data) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || saved.updated !== db.updated) {
        say("Changes in another window. Reload before continuing.");
        return false;
      }
      const updated = { ...next, updated: (saved.updated || 0) + 1 };
      localStorage.setItem(storageKey, JSON.stringify(updated));
      set(updated);
      return true;
    } catch {
      say("Save failed. Check free space and export a backup.");
      return false;
    }
  }
  function patch(p: Partial<Data>) {
    return commit({ ...db, ...p });
  }
  const slots = project(db, today);
  const sync = useScheduleSync(
    true,
    slots,
    !!modal && modal !== "transfer",
    (next) => commit(receiveWeek(db, next, today)),
  );
  const guides = useLibrary(true, sync.active);
  const pack = { ...guides, ...personalPack };
  function toggleSession(entry: Session) {
    const rows = db.sessions || [];
    const exists = rows.includes(entry);
    if (!exists && rows.some((s) => s.quest === entry.quest && !s.stop)) return;
    patch({
      sessions: exists
        ? rows.map((s) =>
            s === entry ? { ...s, stop: Math.max(s.start, Date.now()) } : s,
          )
        : [...rows, entry],
    });
  }
  function track(p: Health) {
    return patch({ health: { ...db.health, [today]: { ...health, ...p } } });
  }
  function navigate(i: number) {
    tabTo(i);
    modeTo(0);
    pick(today);
    expand("");
    show(undefined);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  function edit(q?: Quest) {
    select(q);
    show("editor");
  }
  function update(q: Quest, action: string) {
    if (now) commit(updateRecord(db, today, q, action));
  }
  function openExercise(i: number, j = 0) {
    at(i);
    warming(j);
    show("exercise");
  }
  function openDay(d: string) {
    tabTo(0);
    pick(d);
    expand("");
    document.querySelector("main")?.scrollTo(0, 0);
  }
  useEffect(() => {
    media<Pack>("guide")
      .then((v) => setPack(v || {}))
      .catch(() => say("Photo storage unavailable"));
    media<Photo[]>("photos")
      .then((v) => setPhotos(v || []))
      .catch(() => say("Photo storage unavailable"));
  }, []);
  useEffect(() => {
    function refresh() {
      const d = key();
      if (d !== today) {
        setToday(d);
        pick(d);
        show(undefined);
        expand("");
      }
      if (document.hidden) return;
      const now = new Date(),
        time = pad(now.getHours()) + ":" + pad(now.getMinutes());
      if (last.current === d + time) return;
      last.current = d + time;
      const state = db,
        alerts: string[] = [];
      if (
        state.profile.notifications?.enabled &&
        state.profile.notifications.time === time
      )
        alerts.push("Review your daily quests");
      for (const q of scheduled(state.tasks, d)) {
        const r = state.history[d]?.tasks.find((t) => t.taskId === q.id);
        if (r?.status === "completed") continue;
        if (q.timeStart && q.reminder != null && q.reminder >= 0) {
          const t = new Date(d + "T" + q.timeStart);
          t.setMinutes(t.getMinutes() - q.reminder);
          if (
            key(t) === d &&
            pad(t.getHours()) + ":" + pad(t.getMinutes()) === time
          )
            alerts.push(q.title + " · " + q.timeStart);
        }
        q.subtasks.forEach((s) => {
          if (s.alert && s.time === time && !r?.subtaskCompletions?.[s.id])
            alerts.push(s.title);
        });
      }
      if (alerts.length) say(alerts.join(" · "));
    }
    refresh();
    const id = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [today, db]);
  const done = qs.filter((q) => get(q).status === "completed");
  const pct = Math.round(
    (100 * qs.reduce((n, q) => n + fraction(q, get(q)), 0)) / (qs.length || 1),
  );
  const add = (
    <button className="add" aria-label="Add quest" onClick={() => edit()}>
      <Plus />
    </button>
  );
  const close = () => show(undefined);
  function card(q: Quest) {
    const r = get(q),
      full = r.status === "completed",
      open = expanded === q.id,
      n = q.subtasks.length;
    return (
      <div
        key={q.id}
        className="quest"
        style={{ "--c": color[q.category] } as React.CSSProperties}
      >
        <div className="row qhead">
          <button
            className="tap"
            aria-label={"Complete " + q.title}
            disabled={!now}
            onClick={() => {
              if (full) update(q, "reset");
              else if (profile.honestCheckEnabled !== false) {
                select(q);
                show("honest");
              } else update(q, "all");
            }}
          >
            <Dot on={full} />
          </button>
          <button
            className={"grow " + (full ? "done" : "")}
            onClick={() => (n || q.notes ? expand(open ? "" : q.id) : edit(q))}
          >
            <b>{q.title}</b>
            <small>
              {clockText(q)}
              {n > 0 && " · " + count(r, q) + "/" + n + " steps"}
              {r.status === "partial" && " · Partial"}
              {(q.reminder ?? -1) >= 0 && <Bell size={13} />}
            </small>
          </button>
          <button
            className="tap dim"
            aria-label={"Edit " + q.title}
            onClick={() => edit(q)}
          >
            <Pencil size={17} />
          </button>
          {n > 0 && (
            <button
              className="tap dim"
              aria-label="Show steps"
              onClick={() => expand(open ? "" : q.id)}
            >
              {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
            </button>
          )}
        </div>
        <div className="questTools">
          <Guide title={q.title} steps={q.subtasks} />
          <QuestTime
            plan={q}
            entries={db.sessions}
            date={date}
            toggle={now ? toggleSession : undefined}
          />
        </div>
        {open && (
          <div className="sub">
            {q.notes && <p className="sm gap">{q.notes}</p>}
            {q.subtasks.map((t) => (
              <div className="line" key={t.id}>
                <button
                  className="row grow"
                  style={{ minHeight: 40 }}
                  disabled={!now}
                  onClick={() => update(q, t.id)}
                >
                  <Dot on={full || !!r.subtaskCompletions?.[t.id]} />
                  <span className="grow">{t.title}</span>
                  <small>
                    {t.time}
                    {t.alert && <Bell size={14} />}
                  </small>
                </button>
                <Guide title={t.title} compact />
                {t.duration && (
                  <StepTimer title={t.title} seconds={t.duration} />
                )}
              </div>
            ))}
            {q.plan !== undefined && (
              <button
                className="primary gap"
                onClick={() => {
                  tabTo(2);
                  modeTo(0);
                }}
              >
                Open workout
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
  const title = (t: string, sub: string, action?: React.ReactNode) => (
    <div className="between hd">
      <div className="grow">
        <div className="over">{sub}</div>
        <h1>{t}</h1>
      </div>
      {action}
    </div>
  );
  const row = (s: string, fn: () => void, b?: React.ReactNode) => (
    <button className="line" onClick={fn}>
      <span className="grow">{s}</span>
      {b}
      <ChevronRight size={17} />
    </button>
  );
  const strip = <Strip date={date} set={pick} />;
  const hour = new Date().getHours();
  function todayScreen() {
    return (
      <>
        {title(
          now
            ? "Good " +
                (hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening") +
                ", " +
                profile.name
            : format(date, { weekday: "long" }),
          format(date, { month: "long", day: "numeric", weekday: "long" }),
          <div className="row">
            <button className="streak" onClick={() => navigate(3)}>
              <Flame size={18} />
              {calculateCurrentStreak(history)}
            </button>
            {add}
          </div>,
        )}
        <div className="row" style={{ gap: 18 }}>
          <div
            className="ring"
            style={{ "--pct": pct + "%" } as React.CSSProperties}
          >
            <b>{pct}%</b>
          </div>
          <div className="grow">
            <h2>
              {done.length} of {qs.length} quests
            </h2>
            <small>{qs.length - done.length} remaining</small>
            {db.shortcut !== false && (
              <button
                className="green"
                onClick={() => {
                  tabTo(2);
                  modeTo(0);
                }}
              >
                <Dumbbell size={17} /> {plan?.title || "Weekly workouts"}{" "}
                <ChevronRight size={15} />
              </button>
            )}
          </div>
        </div>
        {strip}
        <div className="between">
          <b className="over">{now ? "Up next" : "Schedule"}</b>
          {!now && (
            <button className="green" onClick={() => pick(today)}>
              Today
            </button>
          )}
          <button onClick={() => show("focus")} className="dim">
            <Timer size={17} /> Focus
          </button>
        </div>
        {!qs.length && (
          <p className="dim">No quests scheduled. Tap + to add one.</p>
        )}
        {qs.filter((q) => !done.includes(q)).map(card)}
        {!!done.length && (
          <div className="section over">Completed · {done.length}</div>
        )}
        {done.map(card)}
      </>
    );
  }
  function calendar() {
    const start = date.slice(0, 8) + "01",
      first = shift(date, -weekday(date)),
      monthLength = new Date(
        dt(date).getFullYear(),
        dt(date).getMonth() + 1,
        0,
      ).getDate();
    return (
      <>
        {title(
          "Calendar",
          format(date, { month: "long", year: "numeric" }),
          add,
        )}
        <Seg options={["Day", "Week", "Month"]} value={mode} on={modeTo} />
        <Pager
          name={
            mode === 2
              ? format(date, { month: "long", year: "numeric" })
              : mode
                ? format(first) + " – " + format(shift(first, 6))
                : format(date)
          }
          move={(n) => {
            if (mode === 2) {
              const m = dt(start);
              m.setMonth(m.getMonth() + n);
              pick(key(m));
            } else pick(shift(date, n * (mode ? 7 : 1)));
          }}
        />
        {mode === 2 ? (
          <div className="grid gap">
            {days.map((s) => (
              <small key={s}>{s}</small>
            ))}
            {range(weekday(start)).map((i) => (
              <span key={i} />
            ))}
            {range(monthLength).map((i) => {
              const d = shift(start, i);
              return (
                <button
                  key={d}
                  className={d === date ? "active" : d === today ? "green" : ""}
                  onClick={() => pick(d)}
                >
                  {i + 1}
                  {scheduled(db.tasks, d).length > 0 && <i />}
                </button>
              );
            })}
          </div>
        ) : (
          strip
        )}
        {mode === 1 ? (
          range(7).map((i) => {
            const d = shift(first, i),
              a = scheduled(db.tasks, d);
            return (
              <button
                key={d}
                className="line"
                onClick={() => {
                  pick(d);
                  modeTo(0);
                }}
              >
                <div className="grow">
                  <b>
                    {days[i]} {format(d)}
                  </b>
                  <small>
                    {a.find((t) => t.plan !== undefined)?.title || a[0]?.title}
                  </small>
                </div>
                {a.length} quests <ChevronRight size={18} />
              </button>
            );
          })
        ) : (
          <>
            {row(format(date) + " · View quests", () => openDay(date))}
            {qs.map((q) => (
              <div key={q.id} className="row gap">
                <small style={{ width: 46 }}>{q.timeStart || "—"}</small>
                <button
                  className="grow entry"
                  style={{ "--c": color[q.category] } as React.CSSProperties}
                  onClick={() => edit(q)}
                >
                  <b>{q.title}</b>
                  <small>
                    {clockText(q)} · {q.priority} priority
                  </small>
                </button>
              </div>
            ))}
          </>
        )}
      </>
    );
  }
  function install() {
    const missing = range(7).filter(
      (i) => !db.tasks.some((q) => q.isActive && q.plan === i),
    );
    if (
      commit(
        revise(
          db,
          [...db.tasks, ...missing.map((i) => setup(i, today))],
          today,
        ),
      )
    ) {
      pick(today);
      say("Workouts added. Edit their times from the calendar.");
    }
  }
  const status = plan ? get(plan) : null;
  const packLink = row(
    Object.keys(pack).length
      ? "Replace exercise photos"
      : "Import exercise photos",
    () => show("pack"),
  );
  function fitness() {
    const h = health.habits || [];
    return (
      <>
        {title(
          "Fitness",
          "Your training week",
          <button className="tap" onClick={() => show("focus")}>
            <Timer />
          </button>,
        )}
        <Seg
          options={["Workout", "Nutrition", "Body"]}
          value={mode}
          on={modeTo}
        />
        {mode === 0 ? (
          <>
            {strip}
            {plan && status ? (
              <>
                <div className="card">
                  <h2>{plan.title}</h2>
                  <small>
                    {clockText(plan)} · {count(status, plan)} of{" "}
                    {plan.subtasks.length} steps
                  </small>
                  {bar(100 * fraction(plan, status))}
                  <button
                    className="primary"
                    onClick={() =>
                      openExercise(
                        Math.max(
                          0,
                          plan.subtasks.findIndex(
                            (t) => !status.subtaskCompletions?.[t.id],
                          ),
                        ),
                      )
                    }
                    disabled={!plan.subtasks.length}
                  >
                    <Play size={16} />
                    {!now || status.status === "completed"
                      ? "Review"
                      : count(status, plan)
                        ? "Continue workout"
                        : "Start workout"}
                  </button>
                </div>
                {plan.subtasks.map((s, i) => {
                  const k = s.move || warm[0];
                  return (
                    <div className="line" key={s.id}>
                      <button
                        className="tap"
                        aria-label={"Check " + s.title}
                        disabled={!now}
                        onClick={() => update(plan, s.id)}
                      >
                        <Dot
                          on={
                            status.status === "completed" ||
                            !!status.subtaskCompletions?.[s.id]
                          }
                        />
                      </button>
                      {s.move != null && pack[k] && (
                        <img className="pic" src={pack[k][1]} alt="" />
                      )}
                      <button className="grow" onClick={() => openExercise(i)}>
                        <b>{s.title}</b>
                        <small>
                          {s.move === 0
                            ? "5 minutes"
                            : s.move
                              ? moves[k][1]
                              : s.time}
                        </small>
                      </button>
                      {s.duration && (
                        <StepTimer title={s.title} seconds={s.duration} />
                      )}
                      <ChevronRight size={16} />
                    </div>
                  );
                })}
                {row("Edit workout", () => edit(plan))}
              </>
            ) : (
              <div className="card">
                <h2>Weekly workout plan</h2>
                <p className="sm gap">
                  Add missing sessions to your schedule starting today. Your
                  current quests stay in place.
                </p>
                {names.map((s, i) => (
                  <div className="line" key={s}>
                    <b>{days[i]}</b>
                    <span className="grow">{s}</span>
                    <small>{i === 5 ? "14:00" : "10:30"}</small>
                  </div>
                ))}
                <button className="primary gap" onClick={install}>
                  Add weekly workouts
                </button>
              </div>
            )}
            {packLink}
            <small>
              Use a comfortable range. Start light and stop if a movement hurts.
            </small>
          </>
        ) : mode === 1 ? (
          <>
            <div className="card">
              <div className="green">
                <Droplets size={18} /> Water today
              </div>
              <div className="between gap">
                <b className="big">
                  {((health.water || 0) / 1000).toFixed(2)} L
                </b>
                <button
                  className="tap"
                  onClick={() =>
                    track({ water: Math.max(0, (health.water || 0) - 250) })
                  }
                >
                  −
                </button>
                <button
                  className="green"
                  onClick={() => track({ water: (health.water || 0) + 250 })}
                >
                  + 250 ml
                </button>
              </div>
            </div>
            <div className="section over">
              Today · {h.length} of {habits.length} habits
            </div>
            {habits.map((s) => (
              <button
                className="line"
                key={s}
                onClick={() =>
                  track({
                    habits: h.includes(s)
                      ? h.filter((x) => x !== s)
                      : [...h, s],
                  })
                }
              >
                <Dot on={h.includes(s)} />
                {s}
              </button>
            ))}
          </>
        ) : (
          <>
            {bodyCard()}
            {row("Log weight and waist", () => show("body"))}
            {row("Progress photos", () => show("photos"), photos.length)}
            {row("Weight history", () => {
              navigate(3);
              modeTo(1);
            })}
          </>
        )}
      </>
    );
  }
  const weights = Object.keys(db.health)
      .sort()
      .filter((d) => db.health[d].kg),
    kg = weights.length ? db.health[weights.at(-1)!].kg : undefined;
  function bodyCard() {
    return (
      <div className="card">
        <small>Last recorded weight</small>
        <div className="big gap">{kg ? kg + " kg" : "—"}</div>
        <small>
          {weights.at(-1)} {db.goal ? " · Goal " + db.goal + " kg" : ""}
        </small>
      </div>
    );
  }
  function exercise() {
    if (!plan || !status) return null;
    const s = plan.subtasks[index];
    if (!s) return null;
    const isWarm = s.move === 0,
      k = isWarm ? warm[warmIndex] : s.move,
      v = k ? moves[k] : null,
      images = k ? pack[k] : null,
      sets = health.sets?.[s.id] || 0;
    const next = () => {
      if (isWarm && warmIndex < warm.length - 1) return warming(warmIndex + 1);
      if (
        now &&
        status.status !== "completed" &&
        !status.subtaskCompletions?.[s.id]
      )
        update(plan, s.id);
      if (index + 1 < plan.subtasks.length) openExercise(index + 1);
      else close();
    };
    return (
      <Sheet
        key={s.id + "-" + warmIndex}
        title={v?.[0] || s.title}
        close={close}
      >
        <div className="between gap">
          <b className="green">{v?.[1]}</b>
          <small>
            {isWarm
              ? "Warm-up " + (warmIndex + 1) + " / " + warm.length
              : "Step " + (index + 1) + " / " + plan.subtasks.length}
          </small>
        </div>
        {images ? (
          <div className="photos">
            {images.map((src, i) => (
              <div key={i}>
                <small className="over">{i ? "02 / End" : "01 / Start"}</small>
                <img
                  alt={i ? "Ending position" : "Starting position"}
                  src={src}
                />
              </div>
            ))}
          </div>
        ) : (
          v && packLink
        )}
        <p>{v?.[2]}</p>
        {!isWarm && now && (
          <div className="between gap">
            <b>Sets completed</b>
            {[-1, 1].map((n) => (
              <div className="row" key={n}>
                <button
                  className="tap"
                  onClick={() =>
                    track({
                      sets: { ...health.sets, [s.id]: Math.max(0, sets + n) },
                    })
                  }
                >
                  {n < 0 ? "−" : "+"}
                </button>
                {n < 0 && <b>{sets}</b>}
              </div>
            ))}
          </div>
        )}
        <small className="gap">{isWarm ? "Move timer" : "Rest timer"}</small>
        <Clock duration={isWarm ? parseInt(v![1]) : 45} />
        <button className="primary" onClick={next}>
          {isWarm && warmIndex < warm.length - 1
            ? "Next warm-up"
            : !now
              ? "Next"
              : index === plan.subtasks.length - 1
                ? "Finish session"
                : "Complete & continue"}
        </button>
      </Sheet>
    );
  }
  function progress() {
    const dates = range(7).map((i) => shift(today, i - 6));
    const results = dates.map((d) => {
      const items = d === today ? qs.map(get) : history[d]?.tasks || [];
      const complete = items.filter((t) => t.status === "completed").length;
      const partial = items.filter((t) => t.status === "partial").length;
      return {
        d,
        complete,
        n: items.length,
        value:
          d === today
            ? pct
            : Math.round(
                (100 * (complete + partial / 2)) / (items.length || 1),
              ),
      };
    });
    const tracked = results.filter((r) => r.n);
    const chart = weights.slice(-30).map((d) => db.health[d].kg!),
      lo = Math.min(...chart),
      hi = Math.max(...chart);
    return (
      <>
        {title(
          "Progress",
          mode === 3
            ? "All recorded sessions"
            : format(dates[0]) + " – " + format(today),
        )}
        <Seg
          options={["Quests", "Weight", "Report", "Time"]}
          value={mode}
          on={modeTo}
        />
        {mode === 3 ? (
          <>
            <h2 className="gap">Quest time log</h2>
            <TimeLog entries={db.sessions} stop={toggleSession} />
          </>
        ) : mode === 0 ? (
          <>
            <div className="card">
              <small>Average on tracked days</small>
              <div className="big gap">
                {tracked.length
                  ? Math.round(
                      tracked.reduce((a, r) => a + r.value, 0) / tracked.length,
                    ) + "%"
                  : "—"}
              </div>
              <div className="chart">
                {results.map((r) => (
                  <div key={r.d} style={{ height: r.value * 0.83 + "%" }}>
                    <small>{r.n ? r.value + "%" : "—"}</small>
                  </div>
                ))}
              </div>
              <div className="row sm">
                {dates.map((d) => (
                  <span key={d}>{days[weekday(d)].slice(0, 2)}</span>
                ))}
              </div>
            </div>
            {row(
              "Weekly report",
              () => modeTo(2),
              results.reduce((a, r) => a + r.complete, 0) + " finished",
            )}
            <p className="line">
              Best streak ·{" "}
              {Math.max(
                db.stats?.bestStreak || 0,
                calculateBestStreak(history),
              )}{" "}
              days
            </p>
            {row(
              "Daily habits",
              () => {
                navigate(2);
                modeTo(1);
              },
              (health.habits?.length || 0) + " / 5",
            )}
            {row("Weight history", () => modeTo(1))}
          </>
        ) : mode === 1 ? (
          <>
            {bodyCard()}
            {row("Log measurements", () => show("body"))}
            {chart.length > 1 && (
              <div className="card">
                <small>Last {chart.length} entries · kg</small>
                <svg viewBox="0 0 310 120" width="100%">
                  <polyline
                    stroke="var(--a)"
                    strokeWidth={3}
                    fill="none"
                    points={chart
                      .map((n, i) =>
                        [
                          5 + (i * 300) / (chart.length - 1),
                          110 - (100 * (n - lo + 0.1)) / (hi - lo + 0.2),
                        ].join(","),
                      )
                      .join(" ")}
                  />
                </svg>
                <small>
                  {format(weights.at(-chart.length)!)} –{" "}
                  {format(weights.at(-1)!)} · {lo} to {hi} kg
                </small>
              </div>
            )}
            {Object.entries(db.health)
              .sort(([a], [b]) => b.localeCompare(a))
              .filter(([, h]) => h.kg || h.waist)
              .map(([d, h]) => (
                <div className="line" key={d}>
                  {d} · {h.kg && h.kg + " kg"} {h.waist && h.waist + " cm"}
                </div>
              ))}
          </>
        ) : (
          <>
            <div className="card">
              <h2>Weekly review</h2>
              <p className="gap">
                {results.reduce((a, r) => a + r.complete, 0)} quests finished ·{" "}
                {tracked.filter((r) => r.complete === r.n).length} perfect days
              </p>
              <small>
                Past partial quests count as half. Untracked days are excluded.
              </small>
            </div>
            {results.map((r) => (
              <div key={r.d} className="between line">
                <span>
                  {days[weekday(r.d)]} {format(r.d)}
                </span>
                <b>{r.n ? r.complete + " of " + r.n : "—"}</b>
              </div>
            ))}
          </>
        )}
      </>
    );
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(db)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "daily-quest-2-" + today + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function me() {
    const pref = (name: string, on: boolean, fn: () => void) => (
      <button className="line" role="switch" aria-checked={on} onClick={fn}>
        <span className="grow">{name}</span>
        <span className={"toggle " + (on ? "yes" : "")}>
          <i />
        </span>
      </button>
    );
    const notify = profile.notifications || { enabled: false, time: "08:00" };
    return (
      <>
        {title("Me", "Daily Quest 2.0")}
        <div className="card">
          <h2>{profile.name}</h2>
          <small>
            {Object.values(history).reduce(
              (a, r) =>
                a + r.tasks.filter((t) => t.status === "completed").length,
              0,
            )}{" "}
            quests completed
          </small>
        </div>
        {pref("Dark mode", profile.theme === "dark", () =>
          patch({
            profile: {
              ...profile,
              theme: profile.theme === "dark" ? "light" : "dark",
            },
          }),
        )}
        {pref("Honest Check", profile.honestCheckEnabled !== false, () =>
          patch({
            profile: {
              ...profile,
              honestCheckEnabled: profile.honestCheckEnabled === false,
            },
          }),
        )}
        {pref("Workout shortcut", db.shortcut !== false, () =>
          patch({ shortcut: db.shortcut === false }),
        )}
        {pref("Daily in-app reminder", notify.enabled, () =>
          patch({
            profile: {
              ...profile,
              notifications: { ...notify, enabled: !notify.enabled },
            },
          }),
        )}
        {notify.enabled && (
          <label>
            While the app is open
            <input
              type="time"
              value={notify.time}
              onChange={(e) =>
                patch({
                  profile: {
                    ...profile,
                    notifications: { ...notify, time: e.target.value },
                  },
                })
              }
            />
          </label>
        )}
        {row(
          "Edit on computer",
          () => show("transfer"),
          sync.active ? <small>{sync.status}</small> : undefined,
        )}
        {row("Pinned dates", () => show("pins"), db.pinnedDates.length)}
        {row("Body goals", () => show("body"))}
        {row("Focus timer", () => show("focus"))}
        {packLink}
        <div className="section over">Stored on this device</div>
        {row("Export data without photos", download)}
        {row("Open classic version", () => show("classic"))}
        <small>
          2.0 started from a copy of your classic data. The two versions save
          separately. Export before clearing browser storage.
        </small>
      </>
    );
  }
  async function addPhoto(file: File) {
    try {
      const image = await createImageBitmap(file),
        canvas = document.createElement("canvas"),
        ratio = Math.min(1, 1080 / Math.max(image.width, image.height));
      canvas.width = image.width * ratio;
      canvas.height = image.height * ratio;
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const next = [
        { date: today, src: canvas.toDataURL("image/jpeg", 0.84) },
        ...photos,
      ];
      await media("photos", next);
      setPhotos(next);
    } catch {
      say("Could not save this image. Try a smaller JPEG.");
    }
  }
  const screen = (
    <div id="phone" className={profile.theme === "light" ? "light" : ""}>
      <main>{[todayScreen, calendar, fitness, progress, me][tab]()}</main>
      <nav>
        {tabs.map((s, i) => {
          const Icon = icons[i];
          return (
            <button
              key={s}
              onClick={() => navigate(i)}
              className={tab === i ? "on" : ""}
            >
              <Icon size={22} />
              {s}
            </button>
          );
        })}
      </nav>
      {modal === "editor" && (
        <Sheet title={selected ? "Edit quest" : "New quest"} close={close}>
          <Editor
            date={date}
            quests={db.tasks}
            original={selected}
            save={(q) => {
              const tasks = selected
                ? db.tasks.map((t) => (t.id === q.id ? q : t))
                : [...db.tasks, q];
              const next = revise(db, tasks, today);
              if (commit(next)) {
                close();
                say(q.isActive ? "Quest saved" : "Removed from schedule", true);
              }
            }}
          />
        </Sheet>
      )}
      {modal === "honest" && selected && (
        <Sheet title="Honest Check" close={close}>
          <h2>{selected.title}</h2>
          <p className="dim gap">
            {selected.subtasks.length
              ? selected.subtasks.length -
                count(get(selected), selected) +
                " steps left. How did it go?"
              : "Did you complete this quest?"}
          </p>
          <button
            className="primary"
            onClick={() => {
              update(selected, "all");
              close();
            }}
          >
            {selected.subtasks.length
              ? "Complete all remaining"
              : "Yes, I did it"}
          </button>
          <button
            className="secondary"
            onClick={() => {
              update(selected, "partial");
              close();
            }}
          >
            Partly done
          </button>
          <button className="secondary" onClick={close}>
            Keep working
          </button>
        </Sheet>
      )}
      {modal === "exercise" && exercise()}
      {modal === "focus" && (
        <Sheet title="Focus timer" close={close}>
          <Seg
            options={["Focus · 25 min", "Break · 5 min"]}
            value={focus}
            on={focusTo}
          />
          <Clock key={focus} duration={focus ? 300 : 1500} />
          <small>Keep this timer open for the session.</small>
        </Sheet>
      )}
      {modal === "body" && (
        <Sheet title="Measurements" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                patch({
                  goal: Number(f.get("goal")) || undefined,
                  health: {
                    ...db.health,
                    [today]: {
                      ...health,
                      kg: Number(f.get("kg")) || undefined,
                      waist: Number(f.get("waist")) || undefined,
                    },
                  },
                })
              )
                close();
            }}
          >
            <label>
              Weight today (kg)
              <input
                name="kg"
                type="number"
                step=".1"
                min="1"
                defaultValue={health.kg}
              />
            </label>
            <label>
              Waist today (cm)
              <input
                name="waist"
                type="number"
                step=".1"
                min="1"
                defaultValue={health.waist}
              />
            </label>
            <label>
              Goal (kg)
              <input
                name="goal"
                type="number"
                step=".1"
                min="1"
                defaultValue={db.goal}
              />
            </label>
            <button className="primary">Save entry</button>
          </form>
        </Sheet>
      )}
      {modal === "pack" && (
        <Sheet title="Exercise photos" close={close}>
          <p>
            Choose your Exercise-photos.json file once. It stays in this
            browser.
          </p>
          <input
            className="gap"
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f)
                try {
                  const p = await readPack(f);
                  setPack(p);
                  close();
                  say(Object.keys(p).length + " photo pairs saved");
                } catch {
                  say(
                    "Could not import this pack. Check the file and storage.",
                  );
                }
            }}
          />
          <small>
            Personal use ·{" "}
            <a href="https://github.com/yuhonas/free-exercise-db">
              Free Exercise DB
            </a>
          </small>
        </Sheet>
      )}
      {modal === "photos" && (
        <Sheet title="Progress photos" close={close}>
          <p className="sm">
            Saved only in this browser. Keep your originals. Photos are excluded
            from exports.
          </p>
          <input
            className="gap"
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) addPhoto(f);
            }}
          />
          <div className="photos">
            {photos.map((p, i) => (
              <div key={i}>
                <small>{p.date}</small>
                <img alt="Progress" src={p.src} />
                <button
                  className="red"
                  onClick={async () => {
                    if (confirm("Remove this photo from Daily Quest?")) {
                      const a = photos.filter((t) => t !== p);
                      try {
                        await media("photos", a);
                        setPhotos(a);
                      } catch {
                        say("Could not remove photo");
                      }
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </Sheet>
      )}
      {modal === "pins" && (
        <Sheet title="Pinned dates" close={close}>
          {db.pinnedDates.map((t) => (
            <div className="line" key={t.id}>
              <b className="grow">{t.label}</b>
              {t.date}
              <button
                className="red"
                onClick={() =>
                  patch({ pinnedDates: db.pinnedDates.filter((x) => x !== t) })
                }
              >
                Remove
              </button>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              patch({
                pinnedDates: [
                  ...db.pinnedDates,
                  {
                    id: uid(),
                    label: String(f.get("name")),
                    date: String(f.get("date")),
                  },
                ],
              });
              e.currentTarget.reset();
            }}
          >
            <label>
              Label
              <input name="name" required />
            </label>
            <label>
              Date
              <input type="date" name="date" required />
            </label>
            <button className="primary">Pin date</button>
          </form>
        </Sheet>
      )}
      {modal === "transfer" && (
        <Sheet title="Edit on computer" close={close}>
          <Transfer
            sync={sync}
            tasks={db.tasks}
            save={(tasks) => {
              if (patch({ tasks })) {
                close();
                say("Schedule updated", true);
              }
            }}
          />
        </Sheet>
      )}
      {modal === "classic" && (
        <Sheet title="Classic version" close={close}>
          <p>
            Classic uses your original data. New entries in either version stay
            separate. You can reopen 2.0 from Today.
          </p>
          <button
            className="secondary"
            onClick={() => {
              localStorage.removeItem("dq-active");
              location.assign("/today?classic=1");
            }}
          >
            Continue to classic
          </button>
        </Sheet>
      )}
      {notice && (
        <div id="toast">
          <span role="status">{notice.text}</span>
          <button type="button" onClick={() => setNotice(undefined)}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
  return <Library.Provider value={pack}>{screen}</Library.Provider>;
}
