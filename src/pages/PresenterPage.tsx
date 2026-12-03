import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionMeta } from "../../shared/protocol";
import { Editor } from "../components/Editor";
import { PresentView } from "../components/PresentView";
import { api, ApiError } from "../lib/api";
import { navigate } from "../lib/nav";
import { clearToken, getToken, setToken } from "../lib/storage";
import { useSession } from "../lib/useSession";
import { useDocumentTitle } from "../lib/title";
import { forgetRecent, recordRecent, refreshRecent } from "../lib/recent";

import { BrandMark } from "../components/Brand";

function Screen({ title, text, home = true }: { title: string; text?: string; home?: boolean }) {
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <BrandMark className="mb-3 size-14" />
      <h1 className="text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">{title}</h1>
      {text && <p className="max-w-md text-muted">{text}</p>}
      {home && (
        <button
          onClick={() => navigate("/")}
          className="mt-3 inline-flex h-11 items-center rounded-full bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 px-6 font-semibold text-white shadow-[0_12px_28px_-12px_rgb(124_108_255/0.9)] hover:brightness-110"
        >
          Home
        </button>
      )}
    </main>
  );
}

export function PresenterPage({ code, pathToken }: { code: string; pathToken: string | null }) {
  useDocumentTitle("Presenter");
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
        recordRecent(m, "presenter");
      },
      (e) => {
        if (dead) return;
        const forbidden = e instanceof ApiError && e.status === 403;
        if (!forbidden) forgetRecent(code);
        setCheck(forbidden ? "forbidden" : "missing");
      },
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
  useDocumentTitle(local.title);
  const [presenting, setPresenting] = useState(initial.sampleDeck === true);
  const metaRef = useRef(local);

  // WS meta supersedes local copy.
  useEffect(() => {
    if (s.meta) setLocal(s.meta);
  }, [s.meta]);
  // Keep the recent list's title and expiry current.
  useEffect(() => refreshRecent(local), [local]);
  useEffect(() => {
    if (s.ended?.deleted) forgetRecent(code);
  }, [s.ended, code]);
  metaRef.current = local;

  // Fallback: report a PDF page count if it wasn't known at upload.
  const tried = useRef(new Set<string>());
  const reportPages = (itemId: string, pages: number) => {
    const it = metaRef.current.items.find((i) => i.id === itemId);
    if (it && it.type === "pdf" && it.pages !== pages && !tried.current.has(itemId)) {
      tried.current.add(itemId);
      api
        .updateItem(code, token, itemId, { pages })
        .then(() => api.getAdmin(code, token))
        .then(setLocal)
        .catch(() => {});
    }
  };

  if (s.ended?.deleted) {
    return <Screen title="Presentation ended" text="All content has been removed." />;
  }

  if (presenting && s.state && !local.ended) {
    return (
      <PresentView
        code={code}
        meta={local}
        state={s.state}
        viewers={s.viewers}
        connected={s.connected}
        ink={s.ink}
        drawInk={s.drawInk}
        offset={s.offset}
        send={s.send}
        onEdit={() => setPresenting(false)}
        onPdfPages={reportPages}
        polls={s.polls}
        activePollId={s.activePollId}
        qa={s.qa}
        notice={s.notice}
        onEnd={() => {
          // Ending drops the owner back to the editor: the deck stays theirs until it expires.
          api.end(code, token).then(
            () => setPresenting(false),
            (e) => alert(e instanceof Error ? e.message : "Failed"),
          );
        }}
        onDelete={() => {
          api.remove(code, token).then(
            () => {
              clearToken(code);
              forgetRecent(code);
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
      polls={s.polls}
      send={s.send}
      connected={s.connected}
      onPresent={() => {
        if (!local.ended) return setPresenting(true);
        // Presenting an ended deck reopens it for viewers.
        api.reopen(code, token).then(
          (m) => {
            setLocal(m);
            setPresenting(true);
          },
          (e) => alert(e instanceof Error ? e.message : "Failed"),
        );
      }}
    />
  );
}
