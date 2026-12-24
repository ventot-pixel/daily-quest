import { useEffect, useRef, useState } from "react";
import { type Slot, parseWeek, same, describe } from "./transfer";

const endpoint = "/api/schedule";
const encode = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
async function keys(secret: string) {
  if (!/^DQ-[a-f0-9]{64}$/.test(secret))
    throw Error("Paste your full private sync key.");
  const digest = (purpose: string) =>
    crypto.subtle.digest("SHA-256", encode.encode(purpose + secret));
  return {
    authorization: "Bearer " + hex(await digest("access:")),
    key: await crypto.subtle.importKey(
      "raw",
      await digest("schedule:"),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    ),
  };
}
const serialize = (slots: Slot[]) =>
  JSON.stringify({ format: "DQ-week-1", slots });
type Session = { secret: string; base: Slot[]; rev: string; items?: Slot[] };
// Shared by tabs on one device. Count attempted requests, including failures,
// over the current UTC day and the preceding 31 days. Reserve reads for edits.
function reserve(kind: "read" | "write", routine = false) {
  const key = "dq-blob-budget-v1";
  const day = Math.floor(Date.now() / 86400000);
  const counts: Record<string, { read: number; write: number }> = JSON.parse(
    localStorage.getItem(key) || "{}",
  );
  for (const d of Object.keys(counts))
    if (Number(d) < day - 31) delete counts[d];
  const used = Object.values(counts).reduce((total, n) => total + n[kind], 0);
  if (used >= (kind === "write" ? 850 : routine ? 3100 : 4200)) {
    if (routine) return false;
    throw Error(
      "Sync budget reached. Edits stay on this device until quota returns.",
    );
  }
  counts[day] ??= { read: 0, write: 0 };
  counts[day][kind]++;
  localStorage.setItem(key, JSON.stringify(counts));
  return true;
}
async function exchange(s: Session, start = false) {
  const { authorization, key } = await keys(s.secret);
  const init = {
    cache: "no-store" as const,
    signal: AbortSignal.timeout(16000),
  };
  const res = await fetch(endpoint, {
    ...init,
    headers: { authorization, "x-revision": s.rev },
  });
  if (res.status === 403) throw Error("Check the private sync key.");
  let remote = s.base,
    rev = s.rev;
  if (res.status === 404 && start) rev = "new";
  else if (res.status === 404)
    throw Error("Connect your iPhone first. Your local copy is safe.");
  else if (res.status === 200) {
    const raw = new Uint8Array(await res.arrayBuffer());
    remote = parseWeek(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: raw.slice(0, 12) },
          key,
          raw.slice(12),
        ),
      ),
    );
    rev = res.headers.get("x-revision")!;
  } else if (res.status !== 304 || !rev)
    throw Error("Sync unavailable. Will retry when connected.");
  return {
    remote,
    rev,
    write: async (items: Slot[]) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const raw = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        encode.encode(serialize(items)),
      );
      reserve("write");
      const r = await fetch(endpoint, {
        ...init,
        method: "PUT",
        keepalive: raw.byteLength < 60000,
        headers: { authorization, "x-revision": rev },
        body: new Blob([iv, raw]),
      });
      if (!r.ok)
        throw Error(
          r.status === 409
            ? "Another edit arrived. Retrying…"
            : "Upload paused. Check your connection.",
        );
      return r.headers.get("x-revision")!;
    },
  };
}
function equal(a?: Slot, b?: Slot) {
  return a && b ? same(a, b) : a === b;
}
export function merge(base: Slot[], local: Slot[], remote: Slot[]) {
  const [old, here, there] = [base, local, remote].map(
    (list) => new Map(list.map((t) => [t.id, t])),
  );
  const out: Slot[] = [];
  for (const id of new Set([...here.keys(), ...there.keys()])) {
    const a = old.get(id),
      b = here.get(id),
      c = there.get(id);
    let value = b;
    if (equal(a, b)) value = c;
    else if (!equal(a, c) && !equal(b, c)) {
      const label = (q?: Slot) => (q ? describe(q) : "Removed");
      const choice = prompt(
        "Both devices edited this quest. Type 1 or 2 to keep a version, or cancel to pause sync.\n\n1 · This device · " +
          label(b) +
          "\n\n2 · Other device · " +
          label(c),
      );
      if (choice !== "1" && choice !== "2")
        throw Error("Conflict paused. Tap Sync now to review.");
      if (choice === "2") value = c;
    }
    if (value) out.push(value);
  }
  return out;
}
export function useScheduleSync(
  phone: boolean,
  items: Slot[],
  paused: boolean,
  receive: (slots: Slot[]) => boolean,
) {
  const name = phone ? "dq-phone-sync" : "dq-mac-sync";
  const session = useRef<Session | null>(null);
  const [active, enable] = useState(false),
    [status, tell] = useState(""),
    [busy, wait] = useState(false);
  const current = useRef({ items, paused, receive });
  const running = useRef(false),
    conflict = useRef(false);
  const fingerprint = serialize(items);
  useEffect(() => {
    current.current = { items, paused, receive };
  });
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      try {
        const raw = localStorage.getItem(name);
        if (!raw) return;
        const s: Session = JSON.parse(raw);
        if (!phone) current.current.receive(parseWeek(serialize(s.items!)));
        session.current = s;
        enable(true);
        tell("Connecting…");
      } catch {
        tell("Could not open sync. Check browser storage.");
      }
    });
    const changed = (e: StorageEvent) => {
      if (e.key === name) {
        session.current = null;
        tell("Changed in another window. Reload to continue.");
      }
    };
    window.addEventListener("storage", changed);
    return () => {
      alive = false;
      window.removeEventListener("storage", changed);
    };
  }, [name, phone]);
  function store(s: Session) {
    localStorage.setItem(name, JSON.stringify(s));
    session.current = s;
  }
  function stage(next: Slot[]) {
    if (!session.current) return false;
    try {
      store({ ...session.current, items: next });
      if (!conflict.current) tell("Saving…");
      return true;
    } catch {
      tell("Storage full. Changes could not be saved.");
      return false;
    }
  }
  const lastRead = useRef(0),
    lastActivity = useRef(Date.now());
  async function run(secret?: string, force = false) {
    if (
      running.current ||
      conflict.current ||
      (!secret &&
        (!session.current || current.current.paused || document.hidden))
    )
      return;
    running.current = true;
    if (secret) {
      wait(true);
      tell("Connecting…");
    }
    const original = session.current;
    const initial = secret ? { secret, base: [], rev: "" } : original!;
    const local = secret && !phone ? [] : current.current.items;
    try {
      parseWeek(serialize(local));
      const routine =
        !secret && !force && serialize(local) === serialize(initial.base);
      if (routine && Date.now() - lastRead.current < 10000) return;
      if (!reserve("read", routine)) {
        tell("Automatic checks paused to save quota. Tap Sync now.");
        return;
      }
      lastRead.current = Date.now();
      const { remote, rev, write } = await exchange(initial, !!secret && phone);
      if (
        session.current !== original ||
        (!secret && current.current.paused) ||
        ((!secret || phone) &&
          serialize(current.current.items) !== serialize(local))
      )
        return;
      const combined = merge(initial.base, local, remote);
      parseWeek(serialize(combined));
      const byId = new Map(remote.map((q) => [q.id, q]));
      const upload =
        rev === "new" ||
        combined.length !== remote.length ||
        combined.some((q) => !equal(q, byId.get(q.id)));
      const version = upload ? await write(combined) : rev;
      if (
        session.current !== original ||
        (!secret && current.current.paused) ||
        ((!secret || phone) &&
          serialize(current.current.items) !== serialize(local))
      )
        return;
      if (
        (secret || serialize(combined) !== serialize(local)) &&
        !current.current.receive(combined)
      )
        throw Error("Reload to continue sync.");
      if (
        secret ||
        version !== initial.rev ||
        serialize(initial.base) !== serialize(combined)
      )
        store({
          secret: initial.secret,
          base: combined,
          rev: version,
          items: phone ? undefined : combined,
        });
      enable(true);
      tell("Synced");
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("Conflict paused"))
        conflict.current = !secret;
      tell(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Sync paused. Check your connection and key.",
      );
    } finally {
      running.current = false;
      wait(false);
    }
  }
  const tick = useRef(run);
  useEffect(() => {
    tick.current = run;
  });
  useEffect(() => {
    if (!active) return;
    const update = () => void tick.current();
    const activity = () => {
      lastActivity.current = Date.now();
    };
    const timer = setInterval(() => {
      const now = Date.now();
      const interval = now - lastActivity.current < 300000 ? 120000 : 1800000;
      if (now - lastRead.current >= interval) update();
    }, 30000);
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    window.addEventListener("focus", activity);
    window.addEventListener("online", update);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
      window.removeEventListener("focus", activity);
      window.removeEventListener("online", update);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [active]);
  useEffect(() => {
    if (!active || paused) return;
    const t = setTimeout(() => void tick.current(), 180);
    return () => clearTimeout(t);
  }, [active, paused, fingerprint]);
  function disconnect() {
    if (
      !confirm(
        "Disconnect this device? The encrypted schedule stays online. Pending desktop edits will be lost.",
      )
    )
      return;
    session.current = null;
    localStorage.removeItem(name);
    location.reload();
  }
  return {
    active,
    status,
    busy,
    stage,
    connect: (s: string) => run(s.trim()),
    disconnect,
    refresh: () => {
      conflict.current = false;
      return run(undefined, true);
    },
  };
}
