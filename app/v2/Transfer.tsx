import { useState } from "react";
import { scheduleText, review, apply, describe } from "../schedule/transfer";
import { type Quest } from "./model";
export default function Transfer({
  sync,
  tasks,
  save,
}: {
  sync: ReturnType<typeof import("../schedule/sync").useScheduleSync>;
  tasks: Quest[];
  save: (tasks: Quest[]) => void;
}) {
  const [secret, enter] = useState("");
  const [text, set] = useState(""),
    [msg, say] = useState(""),
    [manual, show] = useState(false);
  let changes: ReturnType<typeof review> = [],
    error = "";
  if (text.trim())
    try {
      changes = review(text, tasks);
    } catch (e) {
      error =
        e instanceof SyntaxError
          ? "Paste the entire change list."
          : (e as Error).message;
    }
  return (
    <>
      <h3>Automatic schedule sync</h3>
      <p>
        Keep your schedule in sync with your Mac. Your schedule, subquests and
        seven days of checkmarks and quest times sync through encrypted storage.
        Photos, notes, health logs and older history stay here.
      </p>
      {sync.active ? (
        <>
          <p className="green gap">{sync.status}</p>
          <button className="primary" onClick={sync.refresh}>
            Sync now
          </button>
          <button onClick={sync.disconnect}>Disconnect this phone</button>
        </>
      ) : (
        <>
          <label>
            Private sync key
            <input
              type="password"
              autoComplete="off"
              value={secret}
              placeholder="DQ-…"
              onChange={(e) => enter(e.target.value)}
            />
          </label>
          <button
            className="primary gap"
            disabled={sync.busy || !secret.trim()}
            onClick={() => void sync.connect(secret)}
          >
            Connect iPhone
          </button>
          <p role="status">{sync.status}</p>
        </>
      )}
      <h3 className="gap">Manual transfer</h3>
      <p>
        Open <b>daily-quest-seven.vercel.app/schedule</b> on your computer. Copy
        your schedule here, then paste it on the computer.
      </p>
      <small className="gap">
        Includes quest titles, times, categories, priorities, reminders and
        repeat rules. No notes, subtasks, photos or health logs. Use your own
        devices.
      </small>
      <button
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(scheduleText(tasks));
            say("Schedule copied. Paste on your Mac now.");
          } catch {
            show(true);
          }
        }}
      >
        Copy schedule
      </button>
      {msg && <p className="green gap">{msg}</p>}
      <button className="dim" onClick={() => show(!manual)}>
        Copy manually
      </button>
      {manual && (
        <textarea
          readOnly
          aria-label="Schedule to copy"
          value={scheduleText(tasks)}
          onFocus={(e) => e.target.select()}
        />
      )}
      <label>
        Paste changes from your computer
        <textarea
          value={text}
          placeholder="Paste here to review"
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {error && <p className="red">{error}</p>}
      {changes.map(({ before, after }) => (
        <div
          key={after?.id ?? before?.id}
          className="card"
          style={{ background: "var(--sub)", overflowWrap: "anywhere" }}
        >
          <small>{before ? describe(before) : "New quest"}</small>
          {after ? (
            <p>{describe(after)}</p>
          ) : (
            <p className="red">Remove from schedule</p>
          )}
        </div>
      ))}
      {!!changes.length && (
        <>
          <small>
            Recurring changes affect the whole series. Existing checkmarks and
            notes are kept.
          </small>
          <button
            className="primary gap"
            onClick={() => save(apply(tasks, changes))}
          >
            Apply changes ({changes.length})
          </button>
        </>
      )}
    </>
  );
}
