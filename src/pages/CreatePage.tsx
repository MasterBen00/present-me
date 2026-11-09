import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import { navigate } from "../lib/nav";
import { setToken } from "../lib/storage";

export function CreatePage() {
  const [title, setTitle] = useState("");
  const [deleteOnEnd, setDeleteOnEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [join, setJoin] = useState("");

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api.create({ title: title.trim() || "Untitled presentation", deleteOnEnd });
      setToken(r.code, r.token);
      navigate(`/p/${r.code}/${r.token}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create");
      setBusy(false);
    }
  };

  const doJoin = (e: FormEvent) => {
    e.preventDefault();
    const c = join.trim().toUpperCase();
    if (c) navigate(`/v/${encodeURIComponent(c)}`);
  };

  return (
    <main className="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-6 px-4 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Present Me</h1>
        <p className="mt-1 text-slate-400">
          Share slides, images and videos live. Viewers follow along in real time.
        </p>
      </header>

      <form
        onSubmit={create}
        className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-300">Presentation title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Quarterly review"
            maxLength={120}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-indigo-500"
          />
        </label>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={deleteOnEnd}
            onChange={(e) => setDeleteOnEnd(e.target.checked)}
            className="mt-1 size-4 accent-indigo-500"
          />
          <span>
            <span className="block text-sm font-medium">
              Delete everything when the presentation ends
            </span>
            <span className="block text-xs text-slate-400">
              Off by default: content is kept for 30 days so viewers can revisit it.
            </span>
          </span>
        </label>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <button
          disabled={busy}
          className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium hover:bg-indigo-500 disabled:opacity-50"
        >
          {busy ? "Creating…" : "Create presentation"}
        </button>
      </form>

      <form
        onSubmit={doJoin}
        className="flex gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <input
          value={join}
          onChange={(e) => setJoin(e.target.value.toUpperCase())}
          placeholder="Join with code"
          aria-label="Join code"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono tracking-widest uppercase outline-none focus:border-indigo-500"
        />
        <button className="rounded-lg bg-slate-700 px-4 py-2 font-medium hover:bg-slate-600">
          Join
        </button>
      </form>
    </main>
  );
}
