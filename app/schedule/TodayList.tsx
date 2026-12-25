import { Guide } from "../Guide";
import { QuestTime } from "../QuestTime";
import { DurationFields, StepTimer } from "../StepTimer";
import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Bell,
  X,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { uid, occurs } from "../v2/model";
import { type Slot, asQuest, timing } from "./transfer";
import { type StepInfo } from "./checklist";
import css from "./week.module.css";

export function Checklist({
  items,
  today,
  choose,
  colors,
}: {
  items: Slot[];
  today: string;
  choose: (s: Slot) => void;
  colors: Record<string, string>;
}) {
  const [open, expand] = useState<string[]>([]);
  const due = items
    .filter((s) => occurs(asQuest(s), today))
    .sort((a, b) => (a.timeStart || "99").localeCompare(b.timeStart || "99"));
  const completed = due.filter(
    (s) => s.log?.[today]?.status === "completed",
  ).length;
  return (
    <section className={css.checklist}>
      <div className={css.row}>
        <h2>Today</h2>
        <strong>
          {completed} of {due.length}
        </strong>
      </div>
      <progress value={completed} max={due.length || 1} />
      {!due.length && <p>No quests scheduled today.</p>}
      {due.map((s) => {
        const mark = s.log?.[today],
          full = mark?.status === "completed",
          steps = s.steps || [],
          visible = open.includes(s.id);
        const status = (name: string, on: boolean) => (
          <span
            className={css.tick}
            role="img"
            aria-label={name + (on ? " completed" : " pending")}
            data-done={on}
          >
            {on ? <Check size={16} strokeWidth={3} /> : "–"}
          </span>
        );
        return (
          <article
            key={s.id}
            style={{ "--tone": colors[s.category] } as React.CSSProperties}
          >
            <div className={css.questLine}>
              {s.steps && status(s.title, full)}
              <button
                className={css.questTitle}
                aria-expanded={steps.length ? visible : undefined}
                onClick={() =>
                  steps.length
                    ? expand(
                        visible
                          ? open.filter((id) => id !== s.id)
                          : [...open, s.id],
                      )
                    : choose(s)
                }
              >
                <span>
                  <b
                    style={
                      full
                        ? {
                            textDecoration: "line-through",
                            color: "var(--muted)",
                          }
                        : {}
                    }
                  >
                    {s.title}
                  </b>
                  <small>
                    {timing(s)}
                    {steps.length
                      ? " · " +
                        (full ? steps.length : mark?.done.length || 0) +
                        "/" +
                        steps.length +
                        " steps"
                      : ""}
                  </small>
                </span>
                {!!steps.length &&
                  (visible ? (
                    <ChevronDown size={16} />
                  ) : (
                    <ChevronRight size={16} />
                  ))}
              </button>
              <button aria-label={"Edit " + s.title} onClick={() => choose(s)}>
                <Pencil size={15} />
              </button>
            </div>
            <div
              style={{ display: "flex", alignItems: "center", paddingLeft: 8 }}
            >
              <Guide title={s.title} steps={steps} />
              <QuestTime plan={s} date={today} entries={s.sessions} />
            </div>
            {visible &&
              steps.map((t) => (
                <div key={t.id} className={css.stepLine}>
                  {status(t.title, full || !!mark?.done.includes(t.id))}
                  <span>{t.title}</span>
                  <small>{t.time}</small>
                  {t.alert && <Bell size={13} />}
                  <Guide compact title={t.title} />
                  {t.duration && (
                    <StepTimer seconds={t.duration} title={t.title} />
                  )}
                </div>
              ))}
          </article>
        );
      })}
    </section>
  );
}

export function StepEditor({
  steps,
  onChange,
}: {
  steps: StepInfo[];
  onChange: (steps: StepInfo[]) => void;
}) {
  function move(i: number, n: number) {
    const copy = steps.slice();
    copy.splice(n, 0, ...copy.splice(i, 1));
    onChange(copy);
  }
  return (
    <section className={css.stepEditor}>
      <div className={css.row}>
        <h3>Subquests</h3>
        <button
          type="button"
          onClick={() => onChange([...steps, { id: uid(), title: "" }])}
        >
          <Plus size={15} />
          Add step
        </button>
      </div>
      {steps.map((t, i) => {
        const patch = (p: Partial<StepInfo>) =>
          onChange(steps.map((v) => (v.id === t.id ? { ...v, ...p } : v)));
        return (
          <div key={t.id} className={css.stepEdit}>
            <div className={css.row}>
              <input
                aria-label={"Step " + (i + 1)}
                required
                maxLength={1000}
                placeholder="Subquest name"
                value={t.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
              <button
                type="button"
                aria-label={"Remove step " + (i + 1)}
                onClick={() => onChange(steps.filter((v) => v !== t))}
              >
                <X size={15} />
              </button>
            </div>
            <Guide title={t.title} />
            <DurationFields
              title={t.title}
              seconds={t.duration}
              change={(duration) => patch({ duration })}
            />
            <small>Start time (optional)</small>
            <div className={css.row}>
              <input
                type="time"
                aria-label={"Time for step " + (i + 1)}
                value={t.time || ""}
                onChange={(e) => patch({ time: e.target.value })}
              />
              <button
                type="button"
                aria-label={"Reminder for step " + (i + 1)}
                aria-pressed={!!t.alert}
                onClick={() => patch({ alert: !t.alert })}
              >
                <Bell size={15} />
              </button>
              <button
                type="button"
                disabled={!i}
                aria-label={"Move step " + (i + 1) + " up"}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                disabled={i === steps.length - 1}
                aria-label={"Move step " + (i + 1) + " down"}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={15} />
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
