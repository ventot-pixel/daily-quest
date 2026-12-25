/* eslint-disable @next/next/no-img-element */
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Images, X } from "lucide-react";
import { moves, warm } from "./v2/exercises";
import { type Pack, media } from "./v2/media";
import css from "./Guide.module.css";

export const Library = createContext<Pack>({});
export function useLibrary(phone: boolean, paired: boolean) {
  const [library, set] = useState<Pack>({});
  useEffect(() => {
    let alive = true;
    async function load() {
      const raw = localStorage.getItem(phone ? "dq-phone-sync" : "dq-mac-sync");
      const secret = raw && JSON.parse(raw).secret;
      if (!secret) return;
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode("exercise-library:" + secret),
      );
      const k = await crypto.subtle.importKey("raw", hash, "AES-GCM", false, [
        "decrypt",
      ]);
      const cached = await media<ArrayBuffer>("guides-1").catch(
        () => undefined,
      );
      const bin =
        cached ||
        (await (
          await fetch("/guides-1.bin", { cache: "force-cache" })
        ).arrayBuffer());
      const pack = JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: bin.slice(0, 12) },
            k,
            bin.slice(12),
          ),
        ),
      );
      if (alive) set(pack);
      if (!cached) await media("guides-1", bin);
    }
    if (paired) void load().catch(() => {});
    return () => {
      alive = false;
    };
  }, [phone, paired]);
  return paired ? library : {};
}
const extra: Record<number, string> = {
  81: "Barbell row",
  86: "Dumbbell row",
  270: "Face pull",
  272: "Farmer’s carry",
  323: "Hanging knee raise",
  363: "Inverted row",
  386: "Single-leg Romanian deadlift",
  409: "Kneeling hip flexor stretch",
  572: "Pull-up",
  601: "Reverse fly",
  616: "Romanian deadlift",
  641: "Seated cable row",
  679: "Side plank",
  881: "Lat pulldown",
  889: "World’s greatest stretch",
  901: "Bird dog",
  910: "Hip hinge",
  911: "Bird dog · foot slide",
  912: "Easy walk",
  913: "Legs up the wall",
  914: "Kettlebell halo",
  915: "Gentle core brace",
  916: "Pelvic tilt",
};
const rules: [RegExp, number[]][] = [
  [/^warmup$/, warm],
  [/^pushups?$/, [354]],
  [/^plank$/, [551]],
  [/^rows?$/, [495]],
  [/^bridges?$/, [111]],
  [/^curls?$/, [227]],
  [/^kettlebelloneleggeddeadlift/, [386]],
  [/legsupthewall|legsuponwall/, [913]],
  [/childs?pose/, [162]],
  [/knees?(on|to)(the)?chest|kneehug/, [336]],
  [/catcow|catstretch/, [148]],
  [/thoracicrotation/, [477]],
  [/hipflexor/, [409]],
  [/worldsgreateststretch/, [889]],
  [/pelvictilt/, [916]],
  [/corebrac/, [915]],
  [/birddog.*(slide|footback)/, [911]],
  [/birddog/, [901]],
  [/hiphinge/, [910]],
  [/^(easywalk|walk|walking|walkeasily)$/, [912]],
  [/singlelegromanian|oneleggeddeadlift/, [386]],
  [/romaniandeadlift|^rdl/, [616]],
  [/pullups?orlat/, [572, 881]],
  [/latpulldown/, [881]],
  [/pullup/, [572]],
  [/reversefl(y|ie)/, [601]],
  [/inverted.*row/, [363]],
  [/barbellordumbb?ellrow/, [81, 86]],
  [/dumbb?ellrow/, [86]],
  [/barbellrow/, [81]],
  [/cablerow/, [641]],
  [/facepull/, [270]],
  [/farmer.*(carr|walk)/, [272]],
  [/hangingknee/, [323]],
  [/kettlebellhalo/, [914]],
  [/sideplank/, [679]],
  [/^(bodyweight)?squats?$/, [96]],
];
const norm = (s: string) =>
  s
    .toLowerCase()
    .split(/[0-9·]/)[0]
    .replace(/[^a-z]/g, "");
export function identify(title: string) {
  if (/bird[ -]?dog.*(slide|foot back)/i.test(title)) return [911];
  const name = norm(title.replace(/^\s*\d+\s*(?:x|×|reps? of)?\s*/i, ""));
  const id = Object.keys(moves)
    .map(Number)
    .find(
      (k) => name === norm(moves[k][0]) || name === norm(moves[k][0]) + "s",
    );
  return id ? [id] : rules.find(([r]) => r.test(name))?.[1] || [];
}
const label = (i: number) => extra[i] || moves[i]?.[0];
export function Guide({
  title,
  steps = [],
  compact = false,
}: {
  title: string;
  steps?: { title: string }[];
  compact?: boolean;
}) {
  const pack = useContext(Library);
  const ref = useRef<HTMLDialogElement>(null);
  const [open, show] = useState(false);
  const ids = [
    ...new Set([
      ...identify(title),
      ...steps.flatMap((t) => identify(t.title)),
    ]),
  ];
  const match = ids.length > 0;
  const catalog =
    !match &&
    /work\s*out|exc?ercise|stretch|mobility|warm.up|training|yoga/i.test(title);
  const [search, query] = useState("");
  const [picked, pick] = useState(0);
  useEffect(() => {
    if (open) ref.current?.showModal();
  }, [open]);
  if (!match && !catalog) return null;
  const choices = match ? ids : picked ? [picked] : [];
  return (
    <>
      <button
        className={css.open}
        aria-label={"Exercise photos for " + title}
        type="button"
        onClick={() => show(true)}
      >
        <Images size={17} />
        {!compact && "Photos"}
      </button>
      {open &&
        createPortal(
          <dialog
            className={css.gallery}
            ref={ref}
            aria-label="Exercise photos"
            onClose={() => {
              show(false);
              pick(0);
              query("");
            }}
          >
            <header>
              <b>{title}</b>
              <button
                type="button"
                aria-label="Close photos"
                onClick={() => ref.current?.close()}
              >
                <X />
              </button>
            </header>
            {catalog && (
              <>
                <input
                  aria-label="Find exercise"
                  placeholder="Find an exercise"
                  value={search}
                  onChange={(e) => {
                    query(e.target.value);
                    pick(0);
                  }}
                />
                {!picked &&
                  Object.keys({ ...moves, ...extra })
                    .map(Number)
                    .filter((i) =>
                      label(i).toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((i) => (
                      <button type="button" key={i} onClick={() => pick(i)}>
                        {label(i)}
                      </button>
                    ))}
              </>
            )}
            {choices.map((i) => (
              <section key={i}>
                <h3>{label(i)}</h3>
                {pack[i] ? (
                  <div className={css.pair}>
                    {pack[i].map((src, n) => (
                      <figure key={n}>
                        <figcaption>
                          {n
                            ? "02 / " + (i === 914 ? "Midpoint" : "End")
                            : "01 / Start"}
                        </figcaption>
                        <img
                          loading="lazy"
                          src={src}
                          alt={
                            label(i) +
                            (n ? " second position" : " starting position")
                          }
                        />
                      </figure>
                    ))}
                  </div>
                ) : (
                  <p>
                    Photos unavailable. Check your connection and pairing or
                    import your photo pack on the phone.
                  </p>
                )}
                {i >= 910 && <small>AI-generated example</small>}
                {i === 901 && (
                  <small>
                    End photo by{" "}
                    <a href="https://www.ptpioneer.com/">PTPioneer</a> ·{" "}
                    <a href="https://commons.wikimedia.org/wiki/File:Bird_dog_exercise.jpg">
                      resized
                    </a>{" "}
                    ·{" "}
                    <a href="https://creativecommons.org/licenses/by/2.0/">
                      CC BY 2.0
                    </a>
                  </small>
                )}
              </section>
            ))}
            <small>
              Photo library ·{" "}
              <a href="https://github.com/yuhonas/free-exercise-db">
                Free Exercise DB
              </a>
            </small>
          </dialog>,
          document.body,
        )}
    </>
  );
}
