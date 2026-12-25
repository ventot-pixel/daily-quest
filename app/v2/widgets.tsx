import { useEffect, useState, ReactNode } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  X,
  Bell,
  Play,
  Pause,
  RotateCcw,
} from "lucide-react";
import { DurationFields } from "../StepTimer";
import { totals } from "../QuestTime";
import { Guide } from "../Guide";
import { days } from "./exercises";
import {
  Quest,
  uid,
  shift,
  weekday,
  dt,
  pad,
  scheduled,
  overlap,
} from "./model";
export function Dot({ on }: { on: boolean }) {
  return (
    <span className={"dot " + (on ? "checked" : "")}>
      {on && <Check size={15} />}
    </span>
  );
}
export function Seg({
  options,
  value,
  on,
}: {
  options: string[];
  value: number;
  on: (n: number) => void;
}) {
  return (
    <div className="seg">
      {options.map((v, i) => (
        <button
          key={v}
          className={value === i ? "active" : ""}
          onClick={() => on(i)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <div
      id="modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="sheet" role="dialog" aria-modal aria-label={title}>
        <div className="between hd">
          <h2>{title}</h2>
          <button className="tap" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Strip({
  date,
  set,
}: {
  date: string;
  set: (d: string) => void;
}) {
  return (
    <div className="week">
      {days.map((s, i) => {
        const d = shift(date, i - weekday(date));
        return (
          <button
            key={d}
            className={date === d ? "active" : ""}
            onClick={() => set(d)}
          >
            <small>{s}</small>
            {dt(d).getDate()}
          </button>
        );
      })}
    </div>
  );
}
export function Pager({
  name,
  move,
}: {
  name: string;
  move: (n: number) => void;
}) {
  return (
    <div className="between">
      <button className="tap" aria-label="Previous" onClick={() => move(-1)}>
        <ChevronLeft />
      </button>
      <b>{name}</b>
      <button className="tap" aria-label="Next" onClick={() => move(1)}>
        <ChevronRight />
      </button>
    </div>
  );
}
export function Clock({ duration }: { duration: number }) {
  const [end, setEnd] = useState(0),
    [left, setLeft] = useState(duration);
  useEffect(() => {
    if (!end) return;
    const id = setInterval(() => {
      const n = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(n);
      if (!n) setEnd(0);
    }, 250);
    return () => clearInterval(id);
  }, [end]);
  return (
    <div className="row gap">
      <button
        className="secondary"
        onClick={() => {
          if (!left) setLeft(duration);
          setEnd(end ? 0 : Date.now() + 1000 * (left || duration));
        }}
      >
        {end ? <Pause size={18} /> : <Play size={18} />}
        {left ? Math.floor(left / 60) + ":" + pad(left % 60) : "Done"}
      </button>
      <button
        aria-label="Reset timer"
        className="tap"
        onClick={() => {
          setEnd(0);
          setLeft(duration);
        }}
      >
        <RotateCcw size={19} />
      </button>
    </div>
  );
}
export function Editor({
  original,
  date,
  save,
  quests,
}: {
  original?: Quest;
  date: string;
  save: (q: Quest) => void;
  quests: Quest[];
}) {
  const [q, set] = useState<Quest>(() =>
    original
      ? {
          ...original,
          startDate: original.startDate || original.createdAt.slice(0, 10),
        }
      : {
          id: uid(),
          title: "",
          category: "health",
          priority: "medium",
          timeStart: null,
          timeEnd: null,
          notes: null,
          repeat: { type: "one-time" },
          startDate: date,
          subtasks: [],
          isActive: true,
          createdAt: new Date().toISOString(),
        },
  );
  const [remove, ask] = useState(false);
  const patch = (p: Partial<Quest>) => set({ ...q, ...p });
  const conflict = scheduled(quests, q.startDate || date).find(
    (t) => t.id !== q.id && overlap(t, q),
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (q.title.trim())
          save({
            ...q,
            title: q.title.trim(),
            subtasks: q.subtasks.filter((t) => t.title.trim()),
          });
      }}
    >
      <label>
        Quest title
        <input
          required
          value={q.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <div className="row">
        <label>
          Category
          <select
            value={q.category}
            onChange={(e) =>
              patch({ category: e.target.value as Quest["category"] })
            }
          >
            <option value="health">Health</option>
            <option value="work">Work</option>
            <option value="fun">Personal</option>
          </select>
        </label>
        <label>
          Priority
          <select
            value={q.priority}
            onChange={(e) =>
              patch({ priority: e.target.value as Quest["priority"] })
            }
          >
            {["low", "medium", "high"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Start date
        <input
          type="date"
          required
          value={q.startDate}
          onChange={(e) => patch({ startDate: e.target.value })}
        />
      </label>
      <div className="row">
        <label>
          Start
          <input
            type="time"
            value={q.timeStart || ""}
            onChange={(e) => patch({ timeStart: e.target.value || null })}
          />
        </label>
        <label>
          End
          <input
            type="time"
            value={q.timeEnd || ""}
            onChange={(e) => patch({ timeEnd: e.target.value || null })}
          />
        </label>
      </div>
      {q.timeStart && q.timeEnd && q.timeEnd < q.timeStart && (
        <small>Ends next day</small>
      )}
      {conflict && (
        <small className="red">
          Overlaps {conflict.title} on {q.startDate}
        </small>
      )}
      <label>
        In-app reminder
        <select
          value={q.reminder ?? -1}
          onChange={(e) => patch({ reminder: Number(e.target.value) })}
        >
          {[-1, 0, 5, 15, 30].map((v) => (
            <option key={v} value={v}>
              {v < 0 ? "Off" : v ? v + " min before" : "At start"}
            </option>
          ))}
        </select>
      </label>
      <label>
        Repeat
        <select
          value={q.repeat.type}
          onChange={(e) =>
            patch({
              repeat: {
                type: e.target.value as Quest["repeat"]["type"],
                days: [dt(q.startDate!).getDay()],
              },
            })
          }
        >
          {["one-time", "daily", "weekdays", "custom"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {q.repeat.type === "custom" && (
        <div className="week">
          {days.map((v, i) => {
            const d = (i + 1) % 7,
              a = q.repeat.days || [],
              on = a.includes(d);
            return (
              <button
                type="button"
                className={on ? "active" : ""}
                key={v}
                onClick={() =>
                  patch({
                    repeat: {
                      type: "custom",
                      days: on ? a.filter((x) => x !== d) : [...a, d],
                    },
                  })
                }
              >
                {v.slice(0, 2)}
              </button>
            );
          })}
        </div>
      )}
      <p>{totals(q)}</p>
      <Guide title={q.title} steps={q.subtasks} />
      <small>Steps · countdowns and optional start times</small>
      {q.subtasks.map((v, i) => {
        const change = (p: Partial<typeof v>) =>
          patch({
            subtasks: q.subtasks.map((t) =>
              t.id === v.id ? { ...t, ...p } : t,
            ),
          });
        return (
          <div key={v.id} style={{ marginTop: 14 }}>
            <div className="row">
              <input
                aria-label={"Step " + (i + 1)}
                value={v.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </div>
            <Guide title={v.title} />
            <DurationFields
              title={v.title}
              seconds={v.duration}
              change={(duration) => change({ duration })}
            />
            <div className="row">
              <small className="grow">Start time</small>
              <input
                aria-label="Step time"
                type="time"
                value={v.time || ""}
                onChange={(e) => change({ time: e.target.value })}
              />
              <button
                type="button"
                aria-label="Step reminder"
                aria-pressed={!!v.alert}
                className={"tap " + (v.alert ? "green" : "dim")}
                onClick={() => change({ alert: !v.alert })}
              >
                <Bell size={16} />
              </button>
              <button
                type="button"
                aria-label="Remove step"
                className="tap"
                onClick={() =>
                  patch({ subtasks: q.subtasks.filter((t) => t !== v) })
                }
              >
                <X size={15} />
              </button>
            </div>
          </div>
        );
      })}
      <button
        className="green"
        type="button"
        onClick={() =>
          patch({
            subtasks: [
              ...q.subtasks,
              { title: "", id: uid(), completed: false },
            ],
          })
        }
      >
        + Add step
      </button>
      <label>
        Notes
        <textarea
          value={q.notes || ""}
          onChange={(e) => patch({ notes: e.target.value })}
        />
      </label>
      <small>
        Reminders appear while Daily Quest is open. Editing a repeat changes the
        whole series.
      </small>
      <button
        className="primary gap"
        disabled={
          !q.title.trim() ||
          (q.repeat.type === "custom" && !q.repeat.days?.length)
        }
      >
        Save quest
      </button>
      {original && (
        <button
          type="button"
          className="secondary red"
          onClick={() =>
            remove ? save({ ...original, isActive: false }) : ask(true)
          }
        >
          {remove ? "Confirm removal from schedule" : "Remove quest"}
        </button>
      )}
    </form>
  );
}
