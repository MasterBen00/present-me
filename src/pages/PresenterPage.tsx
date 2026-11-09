import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionMeta } from "../../shared/protocol";
import { Editor } from "../components/Editor";
import { PresentView } from "../components/PresentView";
import { api, ApiError, fileUrl } from "../lib/api";
import { navigate } from "../lib/nav";
import { getPdf } from "../lib/pdf";
import { clearToken, getToken, setToken } from "../lib/storage";
import { useSession } from "../lib/useSession";

function Screen({ title, text, home = true }: { title: string; text?: string; home?: boolean }) {
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {text && <p className="max-w-md text-slate-400">{text}</p>}
      {home && (
        <button
          onClick={() => navigate("/")}
          className="mt-2 rounded-lg bg-slate-700 px-4 py-2 hover:bg-slate-600"
        >
          Home
        </button>
      )}
    </main>
  );
}

export function PresenterPage({ code, pathToken }: { code: string; pathToken: string | null }) {
  const token = useMemo(() => pathToken ?? getToken(code), [pathToken, code]);

  useEffect(() => {
    if (pathToken) {
      setToken(code, pathToken);
      history.replaceState(null, "", `/p/${code}`);
    }
  }, [pathToken, code]);

  if (!token) {
    return (
      <Screen
        title="Admin link required"
        text="Open the private presenter link you received when you created this presentation."
      />
    );
  }
  return <Presenter code={code} token={token} />;
}

function Presenter({ code, token }: { code: string; token: string }) {
  const [check, setCheck] = useState<"loading" | "ok" | "forbidden" | "missing">("loading");
  const [initial, setInitial] = useState<SessionMeta | null>(null);

  useEffect(() => {
    let dead = false;
    api.getAdmin(code, token).then(
      (m) => {
        if (dead) return;
        setInitial(m);
        setCheck("ok");
      },
      (e) => !dead && setCheck(e instanceof ApiError && e.status === 403 ? "forbidden" : "missing"),
    );
    return () => {
      dead = true;
    };
  }, [code, token]);

  if (check === "loading") return <Screen title="Loading…" home={false} />;
  if (check === "forbidden")
    return (
      <Screen
        title="Admin link required"
        text="The presenter token is invalid for this presentation."
      />
    );
  if (check === "missing")
    return <Screen title="Presentation not found" text="It may have expired or been deleted." />;
  return <Live code={code} token={token} initial={initial!} />;
}

function Live({ code, token, initial }: { code: string; token: string; initial: SessionMeta }) {
  const s = useSession(code, token);
  const [local, setLocal] = useState<SessionMeta>(initial);
  const [presenting, setPresenting] = useState(false);
  const metaRef = useRef(local);

  // WS meta supersedes local copy.
  useEffect(() => {
    if (s.meta) setLocal(s.meta);
  }, [s.meta]);
  metaRef.current = local;

  // Report page count for converted pptx once PDF.js can open it.
  const tried = useRef(new Set<string>());
  useEffect(() => {
    for (const it of local.items) {
      if (
        it.type === "pptx" &&
        it.status === "ready" &&
        it.pages === 0 &&
        !tried.current.has(it.id)
      ) {
        tried.current.add(it.id);
        getPdf(fileUrl(code, it))
          .then((d) => api.updateItem(code, token, it.id, { pages: d.numPages }))
          .then(() => api.getAdmin(code, token))
          .then(setLocal)
          .catch(() => tried.current.delete(it.id));
      }
    }
  }, [local.items, code, token]);

  const reportPages = (itemId: string, pages: number) => {
    const it = metaRef.current.items.find((i) => i.id === itemId);
    if (it && it.type === "pptx" && it.pages !== pages && !tried.current.has(itemId)) {
      tried.current.add(itemId);
      api
        .updateItem(code, token, itemId, { pages })
        .then(() => api.getAdmin(code, token))
        .then(setLocal)
        .catch(() => {});
    }
  };

  if (s.ended) {
    return (
      <Screen
        title="Presentation ended"
        text={
          s.ended.deleted ? "All content has been removed." : "Content is kept until it expires."
        }
      />
    );
  }

  if (presenting && s.state) {
    return (
      <PresentView
        code={code}
        meta={local}
        state={s.state}
        viewers={s.viewers}
        offset={s.offset}
        send={s.send}
        onEdit={() => setPresenting(false)}
        onPdfPages={reportPages}
        onEnd={() => {
          api.end(code, token).catch((e) => alert(e instanceof Error ? e.message : "Failed"));
        }}
        onDelete={() => {
          api.remove(code, token).then(
            () => {
              clearToken(code);
              navigate("/");
            },
            (e) => alert(e instanceof Error ? e.message : "Failed"),
          );
        }}
      />
    );
  }

  return (
    <Editor
      code={code}
      token={token}
      meta={local}
      setMeta={setLocal}
      onPresent={() => setPresenting(true)}
    />
  );
}
