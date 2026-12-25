"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Pause, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import css from "./StepTimer.module.css";

const format = (s: number) =>
  Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

export function DurationFields({
  seconds = 0,
  change,
  title,
}: {
  seconds?: number;
  change: (n?: number) => void;
  title: string;
}) {
  const min = Math.floor(seconds / 60),
    sec = seconds % 60;
  return (
    <div className={css.fields}>
      <label>
        Timer min
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          placeholder="0"
          value={min || ""}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= 0 && n <= 999)
              change(n * 60 + sec || undefined);
          }}
        />
      </label>
      <label>
        Timer sec
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={59}
          placeholder="0"
          value={sec || ""}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= 0 && min * 60 + n <= 59999)
              change(min * 60 + n || undefined);
          }}
        />
      </label>
      {seconds > 0 && <StepTimer seconds={seconds} title={title} />}
    </div>
  );
}

type Cue = "start" | "tick" | "last" | "finish";
function cue(ctx: AudioContext, kind: Cue) {
  const tick = kind === "tick" || kind === "last";
  const frequency = { start: 740, tick: 470, last: 830, finish: 1050 }[kind];
  const length = tick ? 0.055 : kind === "start" ? 0.18 : 0.34;
  for (const delay of kind === "finish" ? [0, 0.38] : [0]) {
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(
      kind === "tick" ? 0.07 : 0.21,
      at + 0.006,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length);
  }
}

export function StepTimer({
  seconds,
  title,
}: {
  seconds: number;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const interval = useRef<number | undefined>(undefined);
  const remaining = useRef(0);
  const [left, setLeft] = useState(seconds);
  const [running, run] = useState(false);
  const [muted, mute] = useState(false);
  const [silent, warn] = useState(false);
  function stop() {
    window.clearInterval(interval.current);
    run(false);
  }
  function sound(kind: Cue) {
    try {
      const ctx = (audio.current ??= new AudioContext());
      if (ctx.state !== "running") void ctx.resume().catch(() => warn(true));
      cue(ctx, kind);
    } catch {
      warn(true);
    }
  }
  function start(ms: number) {
    stop();
    if (!muted) sound("start");
    remaining.current = ms;
    const deadline = Date.now() + ms;
    let previous = Math.ceil(ms / 1000);
    setLeft(previous);
    run(true);
    interval.current = window.setInterval(() => {
      remaining.current = Math.max(0, deadline - Date.now());
      const n = Math.ceil(remaining.current / 1000);
      if (n === previous) return;
      previous = n;
      setLeft(n);
      if (!n) stop();
      if (!mutedRef.current) sound(!n ? "finish" : n <= 3 ? "last" : "tick");
    }, 80);
  }
  const mutedRef = useRef(false);
  useEffect(() => {
    if (!running || !open || !navigator.wakeLock) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        if (active) lock = sentinel;
        else void sentinel.release();
      })
      .catch(() => {
        // The timer still runs if low power mode prevents a screen lock.
      });
    return () => {
      active = false;
      void lock?.release();
    };
  }, [open, running]);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    el.showModal();
    return () => {
      window.clearInterval(interval.current);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [open]);
  return (
    <>
      <button
        className={css.launch}
        type="button"
        aria-label={"Start timer for " + title + " " + format(seconds)}
        onClick={() => {
          setOpen(true);
          start(seconds * 1000);
        }}
      >
        <Play size={14} fill="currentColor" />
        {format(seconds)}
      </button>
      {open &&
        createPortal(
          <dialog
            className={css.timer}
            ref={dialog}
            aria-label="Subquest timer"
            onClose={() => {
              stop();
              setOpen(false);
            }}
          >
            <div className={css.bar}>
              <button
                type="button"
                aria-label={muted ? "Enable sounds" : "Mute sounds"}
                onClick={() => {
                  mutedRef.current = !muted;
                  mute(!muted);
                  if (muted) sound("tick");
                }}
              >
                {muted ? <VolumeX /> : <Volume2 />}
              </button>
              <button
                aria-label="Close timer"
                type="button"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            <h2>{title || "Subquest"}</h2>
            <div role="timer">{format(left)}</div>
            <p role="status">
              {!left
                ? "Time’s up"
                : running
                  ? "Counting down"
                  : remaining.current < seconds * 1000
                    ? "Paused"
                    : "Ready"}
            </p>
            <div className={css.bar}>
              <button
                type="button"
                aria-label="Reset timer"
                onClick={() => {
                  stop();
                  remaining.current = seconds * 1000;
                  setLeft(seconds);
                }}
              >
                <RotateCcw />
              </button>
              <button
                type="button"
                className={css.primary}
                onClick={() =>
                  running ? stop() : start(remaining.current || seconds * 1000)
                }
              >
                {running ? <Pause /> : <Play />}
                {running
                  ? "Pause"
                  : !left
                    ? "Repeat"
                    : remaining.current < seconds * 1000
                      ? "Resume"
                      : "Start"}
              </button>
            </div>
            <small>
              {silent
                ? "Audio unavailable. Check your sound settings."
                : muted
                  ? "Sounds muted. Keep this screen open."
                  : "Keep this screen open and volume up for sounds."}
            </small>
          </dialog>,
          document.body,
        )}
    </>
  );
}
