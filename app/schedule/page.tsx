"use client";
import { useEffect, useRef, useState } from "react";
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Smartphone,
  ArrowUpRight,
  Undo2,
  Trash2,
  X,
  TriangleAlert,
} from "lucide-react";
import { dt, key, shift, weekday, range, pad, uid } from "../v2/model";
import {
  type Slot,
  parseWeek,
  diff,
  layout,
  changeText,
  timing,
  repeatLabel,
  same,
  describe,
} from "./transfer";
import { Guide, Library, useLibrary } from "../Guide";
import { totals, TimeLog } from "../QuestTime";
import { useScheduleSync } from "./sync";
import { Checklist, StepEditor } from "./TodayList";
import css from "./week.module.css";
const minuteHeight = 2;
const labels = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const cats = { work: "Work", health: "Health", fun: "Personal" };
const colors = { work: "#69b1ff", health: "#ff637d", fun: "#bc88f6" };
const dateText = (s: string) =>
  dt(s).toLocaleDateString("en-GB", { month: "short", day: "numeric" });
function fresh(d: string, id = uid()): Slot {
  return {
    id,
    title: "",
    startDate: d,
    category: "work",
    priority: "medium",
    timeStart: "09:00",
    timeEnd: "10:00",
    repeat: { type: "one-time" },
    reminder: -1,
  };
}
function examples(d: string): Slot[] {
  return [
    ["Morning routine", "06:30", "07:15", "health"],
    ["Morning shift", "07:30", "10:00", "work"],
    ["Mobility", "10:30", "11:00", "health"],
    ["Lunch", "11:00", "11:45", "fun"],
    ["Afternoon shift", "12:00", "16:00", "work"],
    ["Grocery run", "16:30", "17:30", "fun"],
    ["Strength training", "14:00", "14:45", "health"],
    ["Walk", "10:00", "11:00", "health"],
  ].map(([title, timeStart, timeEnd, c], i) => ({
    ...fresh(shift(d, -7), "demo-" + i),
    title,
    timeStart,
    timeEnd,
    category: c as Slot["category"],
    repeat:
      i === 6 || i === 7 || i === 5
        ? { type: "custom", days: [i === 6 ? 6 : i === 7 ? 0 : 3] }
        : i === 2
          ? { type: "custom", days: [1, 3, 5] }
          : { type: "weekdays" },
  }));
}
const cache = "dq-schedule-workspace";
export default function Page() {
  const [today, init] = useState("");
  useEffect(() => {
    const refresh = () => init(key());
    queueMicrotask(refresh);
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <div className={css.planner}>{today && <Planner today={today} />}</div>
  );
}
function RemoveQuest({
  quest,
  paired,
  remove,
}: {
  quest: Slot;
  paired: boolean;
  remove: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming)
    return (
      <button
        type="button"
        className={css.remove}
        onClick={() => setConfirming(true)}
      >
        <Trash2 size={16} /> Remove quest
      </button>
    );
  return (
    <div
      className={css.confirmRemove}
      role="group"
      aria-label="Confirm quest removal"
    >
      <strong>Remove “{quest.title}”?</strong>
      <p>
        {quest.repeat.type === "one-time"
          ? "This removes the quest"
          : "This removes the entire recurring series"}{" "}
        {paired ? "from your Mac and iPhone." : "from this draft."} Your iPhone
        keeps past checkmarks and time logs.
      </p>
      {quest.sessions?.some((s) => !s.stop) && (
        <p>
          A session is running. Stop it on your iPhone under Progress → Time.
        </p>
      )}
      <div className={css.row}>
        <button type="button" onClick={() => setConfirming(false)}>
          Cancel
        </button>
        <button type="button" className={css.remove} onClick={remove}>
          Confirm removal
        </button>
      </div>
    </div>
  );
}
function Planner({ today }: { today: string }) {
  const [week, move] = useState(shift(today, -weekday(today))),
    [base, baseline] = useState<Slot[]>(() => examples(today)),
    [items, replace] = useState(base),
    [demo, isDemo] = useState(true),
    [editing, edit] = useState<Slot | null>(null),
    [transfer, open] = useState(""),
    [text, setText] = useState(""),
    [message, say] = useState(""),
    [work, filter] = useState(false),
    [undo, stack] = useState<Slot[][]>([]);
  const sync = useScheduleSync(false, items, !!editing, (next) => {
    baseline(next);
    replace(next);
    stack([]);
    isDemo(false);
    open("");
    setText("");
    sessionStorage.removeItem(cache);
    return true;
  });
  const library = useLibrary(false, sync.active);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 4 * 60 * minuteHeight;
    queueMicrotask(() => {
      try {
        const raw = sessionStorage.getItem(cache);
        if (raw && !localStorage.getItem("dq-mac-sync")) {
          const a = JSON.parse(raw);
          baseline(a.base);
          replace(a.items);
          isDemo(false);
        }
      } catch {
        say("Open your phone schedule again to continue.");
      }
    });
  }, []);
  const dates = range(7).map((i) => shift(week, i)),
    cols = dates.map((d) => layout(items, d)),
    changes = diff(base, items),
    output = changeText(changes),
    conflicts = cols.filter((c) => c.some((e) => e.overlap)).length;
  const hours = cols
    .flat()
    .filter(
      (e) => e.timed && e.a.category === "work" && e.a.timeStart && e.a.timeEnd,
    )
    .reduce((a, e) => a + e.end - e.start, 0);
  const stored = items.find((a) => a.id === editing?.id),
    dirty =
      !!editing &&
      (!stored ||
        !same(stored, editing) ||
        JSON.stringify(stored.steps) !== JSON.stringify(editing.steps));
  function allow() {
    return !dirty || confirm("Discard the unsaved form edits?");
  }
  function choose(a: Slot | null) {
    if (allow())
      edit(
        a && sync.active && !items.some((q) => q.id === a.id)
          ? { ...a, steps: [], log: {} }
          : a,
      );
  }
  function persist(b: Slot[], a: Slot[]) {
    try {
      sessionStorage.setItem(cache, JSON.stringify({ base: b, items: a }));
    } catch {
      say("Keep this tab open. Browser storage unavailable.");
    }
  }
  function change(a: Slot[], keep = true) {
    if (sync.active && !sync.stage(a)) return;
    if (keep) stack([...undo.slice(-29), items]);
    replace(a);
    edit(null);
    if (!demo && !sync.active) persist(base, a);
  }
  function begin(t: string) {
    if (!allow()) return;
    edit(null);
    setText("");
    say("");
    open(t);
  }
  function load() {
    try {
      const a = parseWeek(text);
      if (
        changes.length &&
        !confirm("Replace the current desktop draft with this schedule?")
      )
        return;
      baseline(a);
      replace(a);
      stack([]);
      persist(a, a);
      isDemo(false);
      filter(false);
      open("");
      setText("");
      say("");
      move(shift(today, -weekday(today)));
    } catch {
      say(
        "Paste the complete schedule from Me → Edit on computer → Copy schedule.",
      );
    }
  }
  function clear() {
    if (
      confirm(
        "Clear the desktop copy and drafts from this tab? Your iPhone stays unchanged.",
      )
    ) {
      sessionStorage.removeItem(cache);
      location.reload();
    }
  }
  function save(a: Slot) {
    if (a.steps)
      a = {
        ...a,
        steps: a.steps.map((t) => ({ ...t, title: t.title.trim() })),
      };
    change(stored ? items.map((t) => (t.id === a.id ? a : t)) : [...items, a]);
    if (a.repeat.type === "one-time")
      move(shift(a.startDate, -weekday(a.startDate)));
    if (a.category !== "work") filter(false);
  }
  function patch(p: Partial<Slot>) {
    if (editing) edit({ ...editing, ...p });
  }
  function bump(d: string, y: number) {
    const n = Math.max(0, Math.min(1425, Math.round(y / 15) * 15)),
      stamp = (m: number) => pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60);
    choose({ ...fresh(d), timeStart: stamp(n), timeEnd: stamp(n + 60) });
  }
  const proposed = editing
    ? [...items.filter((t) => t.id !== editing.id), editing]
    : items;
  const warning = editing
    ? dates.flatMap((d) => {
        const a = layout(proposed, d);
        return a.some((e) => e.overlap && e.a.id === editing.id)
          ? [dateText(d)]
          : [];
      })
    : [];
  const screen = (
    <>
      <header>
        <div className={css.brand}>
          <CalendarCheck2 size={26} /> Daily Quest
        </div>
        <span className={css.divider} />
        <span>Schedule</span>
        <div className={css.fill} />
        {sync.active ? (
          <>
            <strong role="status">{sync.status}</strong>
            <button onClick={sync.refresh}>Sync now</button>
            <button onClick={sync.disconnect}>Disconnect</button>
          </>
        ) : (
          <>
            <button className={css.primary} onClick={() => begin("sync")}>
              Connect iPhone
            </button>
            <button onClick={() => begin("in")}>
              <Smartphone size={17} />
              {demo ? "Load iPhone schedule" : "Refresh from iPhone"}
            </button>
            <button
              disabled={demo || !changes.length}
              onClick={() => begin("out")}
            >
              Copy changes{" "}
              {changes.length > 0 && !demo ? "(" + changes.length + ")" : ""}
              <ArrowUpRight size={17} />
            </button>
          </>
        )}{" "}
      </header>
      <div className={css.notice}>
        {sync.active ? (
          <>
            <strong>Auto-sync</strong>
            <span>
              {editing
                ? "Save or close this quest to resume updates."
                : items.some((t) => !t.steps)
                  ? "Reopen Daily Quest 2.0 on your iPhone to load subquests and checkmarks."
                  : "Edit quests here. Mark them done on your iPhone."}
            </span>
          </>
        ) : demo ? (
          <>
            <strong>Example week</strong>
            <span>
              Try editing a shift, or load your iPhone schedule to work on your
              own quests.
            </span>
          </>
        ) : (
          <>
            <strong>Desktop draft</strong>
            <span>
              Saved in this tab. Copy changes and apply them on your iPhone to
              finish.
            </span>
            <button onClick={clear}>Clear copy</button>
          </>
        )}
      </div>
      <div className={css.tools}>
        <div className={css.pair}>
          <button
            aria-label="Previous week"
            onClick={() => move(shift(week, -7))}
          >
            <ChevronLeft size={17} />
          </button>
          <button aria-label="Next week" onClick={() => move(shift(week, 7))}>
            <ChevronRight size={17} />
          </button>
        </div>
        <h1>
          {dateText(week)} – {dateText(dates[6])} {dates[6].slice(0, 4)}
        </h1>
        <button onClick={() => move(shift(today, -weekday(today)))}>
          Today
        </button>
        <div className={css.fill} />
        <button
          aria-label="Undo desktop edit"
          disabled={!undo.length}
          onClick={() => {
            if (allow()) {
              change(undo[undo.length - 1], false);
              stack(undo.slice(0, -1));
            }
          }}
        >
          <Undo2 size={16} /> Undo
        </button>
        <select
          aria-label="Calendar filter"
          value={work ? "work" : "all"}
          onChange={(e) => filter(e.target.value === "work")}
        >
          <option value="all">All quests</option>
          <option value="work">Work only</option>
        </select>
        <button
          className={css.primary}
          onClick={() => choose(fresh(dates.includes(today) ? today : week))}
        >
          <Plus size={17} />
          New quest
        </button>
      </div>
      <div className={css.content}>
        <div className={css.board} ref={scroll}>
          <div className={css.sheet}>
            <div className={css.head}>
              <span>Local</span>
              {dates.map((d, i) => (
                <div key={d}>
                  {labels[i].slice(0, 3)}{" "}
                  <b className={d === today ? css.now : ""}>
                    {dt(d).getDate()}
                  </b>
                  {cols[i]
                    .filter(
                      (e) => !e.timed && (!work || e.a.category === "work"),
                    )
                    .map((e) => (
                      <button key={e.a.id} onClick={() => choose(e.a)}>
                        {e.a.title}
                      </button>
                    ))}
                </div>
              ))}
            </div>
            <div
              className={css.grid}
              style={
                { "--hour": 60 * minuteHeight + "px" } as React.CSSProperties
              }
            >
              <div>
                {range(24).map((h) => (
                  <small key={h}>{pad(h)}:00</small>
                ))}
              </div>
              {cols.map((events, i) => (
                <div
                  key={i}
                  className={css.day}
                  onClick={(e) => {
                    if (e.target === e.currentTarget)
                      bump(
                        dates[i],
                        (e.clientY -
                          e.currentTarget.getBoundingClientRect().top) /
                          minuteHeight,
                      );
                  }}
                >
                  {events
                    .filter(
                      (e) => e.timed && (!work || e.a.category === "work"),
                    )
                    .map(({ a, start, end, offset, lane, cols, overlap }) => (
                      <button
                        key={a.id + offset}
                        aria-label={labels[i] + " " + a.title + " " + timing(a)}
                        title={a.title + " · " + timing(a)}
                        className={css.event}
                        data-compact={(end - start) * minuteHeight < 28}
                        style={
                          {
                            "--tone": colors[a.category],
                            "--duration": (end - start) * minuteHeight + "px",
                            top: start * minuteHeight,
                            height: "var(--duration)",
                            left: "calc(" + (lane * 100) / cols + "% + 2px)",
                            width: "calc(" + 100 / cols + "% - 4px)",
                            outline:
                              editing?.id === a.id
                                ? "2px solid currentColor"
                                : "",
                          } as React.CSSProperties
                        }
                        onClick={() => choose(a)}
                      >
                        <b>
                          {a.log?.[shift(dates[i], offset)]?.status ===
                          "completed"
                            ? "✓ "
                            : ""}
                          {overlap && <TriangleAlert size={12} />} {a.title}
                        </b>
                        <span>{offset ? "Until " + a.timeEnd : timing(a)}</span>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        <aside key={editing?.id || "overview"}>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save({ ...editing, title: editing.title.trim() });
              }}
            >
              <div className={css.row}>
                <h2>{stored ? "Edit quest" : "New quest"}</h2>
                <button
                  type="button"
                  aria-label="Close editor"
                  onClick={() => choose(null)}
                >
                  <X size={17} />
                </button>
              </div>
              <label>
                Title
                <input
                  required
                  value={editing.title}
                  maxLength={1000}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </label>
              <div className={css.row}>
                <label>
                  Start
                  <input
                    type="time"
                    value={editing.timeStart || ""}
                    onChange={(e) =>
                      patch({ timeStart: e.target.value || null })
                    }
                  />
                </label>
                <label>
                  End
                  <input
                    type="time"
                    value={editing.timeEnd || ""}
                    onChange={(e) => patch({ timeEnd: e.target.value || null })}
                  />
                </label>
              </div>
              {editing.timeStart &&
                editing.timeEnd &&
                editing.timeEnd < editing.timeStart && (
                  <p>Ends the following day.</p>
                )}
              <label>
                Start date
                <input
                  type="date"
                  required
                  min="1900-01-01"
                  max="9999-12-31"
                  value={editing.startDate}
                  onChange={(e) => patch({ startDate: e.target.value })}
                />
              </label>
              <label>
                Repeat
                <select
                  value={editing.repeat.type}
                  onChange={(e) =>
                    patch({
                      repeat: {
                        type: e.target.value as Slot["repeat"]["type"],
                        days: editing.repeat.days || [
                          dt(editing.startDate || today).getDay(),
                        ],
                      },
                    })
                  }
                >
                  <option value="one-time">Once</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Monday to Friday</option>
                  <option value="custom">Selected days</option>
                </select>
              </label>
              {editing.repeat.type === "custom" && (
                <div className={css.days}>
                  {labels.map((s, i) => {
                    const a = editing.repeat.days || [],
                      n = (i + 1) % 7,
                      on = a.includes(n);
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={on}
                        aria-label={s}
                        onClick={() =>
                          patch({
                            repeat: {
                              type: "custom",
                              days: on ? a.filter((x) => x !== n) : [...a, n],
                            },
                          })
                        }
                      >
                        {s.slice(0, 2)}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className={css.row}>
                <label>
                  Category
                  <select
                    value={editing.category}
                    onChange={(e) =>
                      patch({ category: e.target.value as Slot["category"] })
                    }
                  >
                    {Object.entries(cats).map(([v, s]) => (
                      <option key={v} value={v}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Priority
                  <select
                    value={editing.priority}
                    onChange={(e) =>
                      patch({ priority: e.target.value as Slot["priority"] })
                    }
                  >
                    {["low", "medium", "high"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                In-app reminder
                <select
                  value={editing.reminder ?? -1}
                  onChange={(e) => patch({ reminder: Number(e.target.value) })}
                >
                  {[-1, 0, 5, 15, 30].map((v) => (
                    <option key={v} value={v}>
                      {v === -1 ? "Off" : !v ? "At start" : v + " min before"}
                    </option>
                  ))}
                </select>
              </label>
              <p>{totals(editing)}</p>
              <Guide title={editing.title} steps={editing.steps} />
              {sync.active && editing.steps && (
                <StepEditor
                  steps={editing.steps}
                  onChange={(steps) => patch({ steps })}
                />
              )}
              {warning.length > 0 && (
                <p className={css.warn}>
                  Overlaps another quest on {warning.join(", ")}.
                </p>
              )}
              {editing.repeat.type !== "one-time" && (
                <p>
                  Schedule and subquest edits apply to the whole series. Mark
                  quests and steps done on your iPhone.
                </p>
              )}
              <button
                className={css.primary}
                disabled={
                  !editing.title.trim() ||
                  editing.steps?.some((t) => !t.title.trim()) ||
                  !!(
                    editing.timeStart && editing.timeStart === editing.timeEnd
                  ) ||
                  (editing.repeat.type === "custom" &&
                    !editing.repeat.days?.length)
                }
              >
                {sync.active ? "Save changes" : "Save to draft"}
              </button>
              {stored && (
                <RemoveQuest
                  key={stored.id}
                  quest={stored}
                  paired={sync.active}
                  remove={() => change(items.filter((q) => q.id !== stored.id))}
                />
              )}
            </form>
          ) : (
            <>
              {sync.active && (
                <details style={{ marginBottom: 15 }}>
                  <summary style={{ cursor: "pointer" }}>
                    Quest time log · last 7 days
                  </summary>
                  <TimeLog entries={items.flatMap((s) => s.sessions || [])} />
                </details>
              )}
              {sync.active && (
                <Checklist
                  today={today}
                  items={items.filter((s) => !work || s.category === "work")}
                  colors={colors}
                  choose={choose}
                />
              )}
              <h2>Week overview</h2>
              <div className={css.number}>
                {Math.floor(hours / 60)}h {hours % 60 || ""}
                {hours % 60 ? "m" : ""}
              </div>
              <p>Scheduled work with start and end times</p>
              {conflicts > 0 && (
                <p className={css.warn}>
                  {conflicts} {conflicts === 1 ? "day has" : "days have"}{" "}
                  overlapping quests.
                </p>
              )}
              <h3>Schedule list</h3>
              <p>
                Select a quest to edit it or click an empty time to add one.
              </p>
              {items
                .filter((a) => !work || a.category === "work")
                .sort((a, b) =>
                  (a.timeStart || "99").localeCompare(b.timeStart || "99"),
                )
                .map((a) => (
                  <button
                    key={a.id}
                    className={css.item}
                    onClick={() => choose(a)}
                  >
                    <i style={{ background: colors[a.category] }} />
                    <span>
                      <b>{a.title}</b>
                      <small>
                        {timing(a)} · {repeatLabel(a)}
                      </small>
                      <small>{totals(a)}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))}
            </>
          )}
        </aside>
      </div>
      {transfer && (
        <div className={css.overlay}>
          <section role="dialog" aria-modal>
            <div className={css.row}>
              <h2>
                {transfer === "sync"
                  ? "Connect iPhone"
                  : transfer === "in"
                    ? "Load iPhone schedule"
                    : "Review your draft"}
              </h2>
              <button aria-label="Close" onClick={() => open("")}>
                <X size={18} />
              </button>
            </div>
            {transfer === "sync" ? (
              <>
                <p>
                  Use the same private key on both devices. On iPhone, go to Me
                  → Edit on computer. This browser will remember your key.
                </p>
                <label>
                  Choose a local key file or paste below
                  <input
                    type="file"
                    accept=".txt"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const value =
                        file.size < 100 ? (await file.text()).trim() : "";
                      if (!/^DQ-[a-f0-9]{64}$/.test(value)) {
                        say("Choose your Daily Quest private key file.");
                        setText("");
                        return;
                      }
                      setText(value);
                      say("Key ready on this device.");
                    }}
                  />
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  aria-label="Private sync key"
                  placeholder="DQ-…"
                  style={{ width: "100%", marginBottom: 15 }}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                <button
                  className={css.primary}
                  disabled={sync.busy || !text.trim()}
                  onClick={() => {
                    if (
                      !changes.length ||
                      confirm("Replace this draft with your synced schedule?")
                    )
                      void sync.connect(text);
                  }}
                >
                  Connect Mac
                </button>
                <p role="status">{sync.status}</p>
              </>
            ) : transfer === "in" ? (
              <>
                <p>
                  On your iPhone open Daily Quest 2.0 → Me → Edit on computer →
                  Copy schedule. Paste below using Universal Clipboard.
                </p>
                <textarea
                  aria-label="Phone schedule"
                  placeholder="Paste your schedule here"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                <p>
                  Your schedule stays in this browser tab. Loading a new copy
                  replaces its draft.
                </p>
                <button
                  className={css.primary}
                  disabled={!text.trim()}
                  onClick={load}
                >
                  Load schedule
                </button>
              </>
            ) : (
              <>
                {changes.map((c) => (
                  <p key={(c.after ?? c.before).id}>
                    <b>{!c.after ? "Remove" : c.before ? "Update" : "Add"}</b>{" "}
                    {describe(c.after ?? c.before)}
                  </p>
                ))}
                <p>
                  Copy below. On your iPhone, go to Me → Edit on computer, paste
                  the changes and review them before tapping Apply.
                </p>
                <textarea
                  readOnly
                  aria-label="Changes to paste"
                  value={output}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  className={css.primary}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(output);
                      say(
                        "Copied. Paste on your phone now. Refresh from iPhone after applying.",
                      );
                    } catch {
                      say("Select the text above and copy it manually.");
                    }
                  }}
                >
                  <Copy size={17} /> Copy for iPhone
                </button>
              </>
            )}
            {message && <p role="status">{message}</p>}
          </section>
        </div>
      )}
    </>
  );
  return <Library.Provider value={library}>{screen}</Library.Provider>;
}
