import { useNavigate } from "react-router-dom";
import { AssistantDraft } from "./assistant-draft";
import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import Markdown from "react-markdown";
import {
  Paperclip,
  ThumbsUp,
  ThumbsDown,
  ArrowUp,
  Square,
  Copy,
  RotateCcw,
  Plus,
  MessageSquare,
  X,
} from "lucide-react";
import { AIOrb, type OrbState } from "./orb";
import { chatStream, type Prompt } from "./api/client";
import type { State } from "./data";
export default function Chat({
  s,
  seed,
  chatId,
  selectChat,
  refresh,
  go,
}: {
  s: State;
  seed: string;
  chatId: string;
  selectChat: (id: string) => void;
  refresh: () => Promise<State>;
  go: (p: string) => void;
}) {
  const { setDraft } = React.useContext(AssistantDraft);
  const navigate = useNavigate();
  const handoff = !s.ai && import.meta.env.CONNECTED_AVAILABLE;
  function continueInWorkspace() {
    setDraft(input.trim());
    navigate("/connected#assistant");
  }
  const [input, type] = useState(seed),
    [query, search] = useState(""),
    [attach, show] = useState(false),
    [files, choose] = useState<string[]>([]),
    [stage, set] = useState<OrbState>("idle"),
    [answer, write] = useState(""),
    [pending, send] = useState<Prompt>(),
    [failed, retry] = useState<Prompt>(),
    [error, fail] = useState(""),
    [notice, note] = useState("");
  const controller = useRef<AbortController | null>(null),
    log = useRef<HTMLDivElement>(null);
  const chats = s.items.filter((x) => x.kind === "AI Assistant"),
    history = chats.find((x) => x._id === chatId);
  const docs = s.items.filter((x) => x.kind === "Documents" && x.mime);
  const busy = stage === "thinking" || stage === "streaming";
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [answer, chatId, stage]);
  function select(id: string) {
    selectChat(id);
    type("");
    choose([]);
    send(undefined);
    retry(undefined);
    fail("");
    set("idle");
    note("");
    show(false);
  }
  async function submit(req: Prompt) {
    if (busy || !req.prompt.trim()) return;
    if (handoff) return continueInWorkspace();
    if (!s.ai) return;
    const c = new AbortController();
    controller.current = c;
    send(req);
    retry(undefined);
    type("");
    show(false);
    write("");
    fail("");
    set("thinking");
    note("");
    try {
      const id = await chatStream(s.owner, req, c.signal, (chunk) => {
        set("streaming");
        write((prev) => prev + chunk);
      });
      await refresh();
      selectChat(id);
      set("success");
      choose([]);
    } catch (e) {
      set(c.signal.aborted ? "idle" : "error");
      fail(c.signal.aborted ? "Generation stopped." : (e as Error).message);
      type(req.regenerate ? "" : req.prompt);
      retry(req);
    } finally {
      send(undefined);
      write("");
    }
  }
  const turns = history?.turns || [];
  const oldBody = history?.body?.split(
    "\n\n**You**\n\n" + turns[0]?.prompt + "\n\n**BizPilot**",
  )[0];
  return (
    <div className="chat-layout">
      <div className="card threads">
        <button className="soft" disabled={busy} onClick={() => select("")}>
          <Plus /> New conversation
        </button>
        <input
          placeholder="Search conversations"
          aria-label="Search conversations"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {chats.length === 0 && <small>Saved chats appear here.</small>}
        {chats
          .filter((x) =>
            (x.title + x.body).toLowerCase().includes(query.toLowerCase()),
          )
          .map((x) => (
            <button
              key={x._id}
              disabled={busy}
              className={x === history ? "active" : ""}
              onClick={() => select(x._id)}
            >
              <MessageSquare />
              {x.title}
            </button>
          ))}
      </div>
      <section className="card conversation">
        <div className="between">
          <h2>AI Assistant</h2>
          <small>
            {s.business} · {handoff ? "Question draft" : "Shared chat"}
          </small>
        </div>
        <div className="transcript" ref={log} role="log" aria-busy={busy}>
          {!history && !pending && (
            <div className="welcome">
              <AIOrb state={stage} />
              <h3>What are you working on?</h3>
              <p>
                {handoff
                  ? "Start a question here. Review it in your signed-in workspace before sending."
                  : "Ask about your projects, finances or next business decision."}
              </p>
              <div className="flex">
                {(handoff
                  ? [
                      "Plan a product launch",
                      "How can I test demand for my idea?",
                      "Write three customer interview questions",
                    ]
                  : [
                      "Summarize my open tasks",
                      "Compare revenue and expenses",
                      "Plan a product launch",
                    ]
                ).map((x) => (
                  <button className="soft" key={x} onClick={() => type(x)}>
                    {x}
                  </button>
                ))}
              </div>
            </div>
          )}
          {oldBody && (
            <div className="markdown">
              <Markdown skipHtml components={{ img: () => null }}>
                {oldBody}
              </Markdown>
            </div>
          )}
          {turns.slice(0, pending?.regenerate ? -1 : undefined).map((t, i) => (
            <div key={i}>
              <p className="user-msg">{t.prompt}</p>
              <motion.div
                className="markdown"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <Markdown skipHtml components={{ img: () => null }}>
                  {t.answer}
                </Markdown>
              </motion.div>
              <div className="flex feedback">
                <button
                  aria-label="Copy response"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(t.answer);
                      note("Copied");
                    } catch {
                      note("Copy unavailable");
                    }
                  }}
                >
                  <Copy />
                </button>
                {[ThumbsUp, ThumbsDown].map((Icon, k) => (
                  <button
                    key={k}
                    aria-label={k ? "Not useful" : "Useful"}
                    onClick={() => {
                      localStorage.setItem(
                        "feedback-" + s.me + chatId + i,
                        String(k),
                      );
                      note("Feedback saved on this device");
                    }}
                  >
                    <Icon />
                  </button>
                ))}
                {i === turns.length - 1 && (
                  <button
                    disabled={busy || !s.ai}
                    onClick={() =>
                      submit({
                        prompt: t.prompt,
                        files: t.files,
                        kind: "AI Assistant",
                        thread: chatId,
                        regenerate: true,
                      })
                    }
                  >
                    <RotateCcw /> Regenerate
                  </button>
                )}
              </div>
            </div>
          ))}
          {pending && (
            <>
              <p className="user-msg">{pending.prompt}</p>
              <div className="markdown">
                <Markdown skipHtml components={{ img: () => null }}>
                  {answer}
                </Markdown>
              </div>
            </>
          )}
        </div>
        <div className="flex chat-status" role="status">
          {(busy || history || error) && <AIOrb state={stage} />}
          <small>
            {error ||
              notice ||
              (stage === "thinking"
                ? "Thinking…"
                : stage === "streaming"
                  ? "Writing…"
                  : handoff
                    ? "Only your question carries over in this tab. Sign in to get an answer."
                    : !s.ai
                      ? "AI chat is unavailable on this server."
                      : stage === "success"
                        ? "Saved to workspace"
                        : "Gemini can use recent tasks, projects and finance records.")}
          </small>
          {handoff && (
            <button
              type="button"
              className="link"
              onClick={continueInWorkspace}
            >
              {input.trim() ? "Continue to AI" : "Open workspace AI"}
            </button>
          )}
          {failed && (
            <button className="link" onClick={() => submit(failed)}>
              Retry
            </button>
          )}
        </div>
        {attach && (
          <div className="attachments">
            <div className="between">
              <button className="link" onClick={() => go("Documents")}>
                Upload in Documents
              </button>
              <button
                aria-label="Close attachments"
                onClick={() => show(false)}
              >
                <X />
              </button>
            </div>
            {docs.map((x) => (
              <label key={x._id}>
                <input
                  type="checkbox"
                  checked={files.includes(x._id)}
                  disabled={!files.includes(x._id) && files.length >= 2}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...files, x._id]
                        : files.filter((f) => f !== x._id),
                    )
                  }
                />
                {x.title}
              </label>
            ))}
          </div>
        )}
        <form
          className="compose"
          onSubmit={(e) => {
            e.preventDefault();
            submit({
              kind: "AI Assistant",
              prompt: input.trim(),
              thread: chatId || undefined,
              files,
            });
          }}
        >
          {s.ai && (
            <button
              aria-label="Attach workspace files"
              disabled={busy}
              type="button"
              onClick={() => show(!attach)}
            >
              <Paperclip />
              {files.length || ""}
            </button>
          )}
          <textarea
            aria-label="Message"
            value={input}
            disabled={busy}
            maxLength={handoff ? 4000 : 60000}
            rows={2}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Ask BizPilot…"
            onChange={(e) => type(e.target.value)}
          />
          {busy ? (
            <button
              type="button"
              key="stop"
              aria-label="Stop generation"
              className="primary"
              onClick={(event) => {
                event.preventDefault();
                controller.current?.abort();
              }}
            >
              <Square />
            </button>
          ) : (
            <button
              className="primary"
              key="send"
              type="submit"
              aria-label={
                handoff ? "Continue with this question" : "Send message"
              }
              disabled={!input.trim() || (!s.ai && !handoff)}
            >
              <ArrowUp />
            </button>
          )}
        </form>
      </section>
    </div>
  );
}
