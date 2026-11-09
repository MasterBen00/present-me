import { useEffect, useRef, useState } from "react";
import { SlideRenderer } from "../components/SlideRenderer";
import { api, ApiError } from "../lib/api";
import { navigate } from "../lib/nav";
import { useSession } from "../lib/useSession";

function Screen({ title, text }: { title: string; text?: string }) {
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {text && <p className="max-w-md text-slate-400">{text}</p>}
      <button
        onClick={() => navigate("/")}
        className="mt-2 rounded-lg bg-slate-700 px-4 py-2 hover:bg-slate-600"
      >
        Home
      </button>
    </main>
  );
}

export function ViewerPage({ code }: { code: string }) {
  const [probe, setProbe] = useState<"loading" | "ok" | "missing" | "expired">("loading");
  useEffect(() => {
    let dead = false;
    api.get(code).then(
      () => !dead && setProbe("ok"),
      (e) => !dead && setProbe(e instanceof ApiError && e.status === 410 ? "expired" : "missing"),
    );
    return () => {
      dead = true;
    };
  }, [code]);

  if (probe === "loading") return <Screen title="Loading…" />;
  if (probe === "missing")
    return <Screen title="Presentation not found" text={`No presentation with code ${code}.`} />;
  if (probe === "expired")
    return (
      <Screen
        title="Presentation expired"
        text="This presentation has expired and its content was removed."
      />
    );
  return <Viewer code={code} />;
}

function Viewer({ code }: { code: string }) {
  const s = useSession(code, null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  if (s.ended) {
    return s.ended.deleted ? (
      <Screen
        title="Presentation ended"
        text="The presenter ended this presentation and its content was removed."
      />
    ) : (
      <Screen title="Presentation ended" text="Thanks for watching." />
    );
  }
  if (!s.meta || !s.state) return <Screen title={s.connected ? "Loading…" : "Connecting…"} />;

  const item = s.meta.items[s.state.itemIndex];
  const ptr = s.state.pointer;

  return (
    <div ref={stageRef} className="relative flex h-full flex-col bg-black">
      <div className="flex items-center gap-3 px-3 py-2 text-sm text-slate-300">
        <span className="min-w-0 flex-1 truncate font-medium">{s.meta.title}</span>
        <span className="flex items-center gap-1.5">
          <span
            className={`size-2 rounded-full ${s.connected ? "animate-pulse bg-red-500" : "bg-slate-500"}`}
          />
          {s.connected ? "Live" : "Reconnecting…"}
        </span>
        <button
          onClick={() => (fs ? document.exitFullscreen() : stageRef.current?.requestFullscreen())}
          className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700"
        >
          {fs ? "Exit full screen" : "Full screen"}
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        {item ? (
          <SlideRenderer
            key={item.id}
            code={code}
            item={item}
            page={s.state.page}
            media={s.state.media}
            offset={s.offset}
            role="viewer"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-slate-400">
            Waiting for the presenter to add content…
          </div>
        )}
        {ptr && item && (
          <div
            className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_12px_4px_rgba(239,68,68,.6)]"
            style={{ left: `${ptr.x * 100}%`, top: `${ptr.y * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}
