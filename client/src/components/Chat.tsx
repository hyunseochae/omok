import { useEffect, useRef, useState } from "react";
import { socket } from "../lib";
import type { ChatMessage } from "../types";

const EMOJIS = ["🔥", "😱", "😂", "👏", "🤔", "😎", "😭", "🥱"];

interface PanelProps {
  title: string;
  messages: ChatMessage[];
  myId: string;
  scope: "all" | "team";
  disabledText?: string; // 있으면 입력 불가
  emojis?: boolean;
  className?: string;
}

function ChatPanel({ title, messages, myId, scope, disabledText, emojis, className = "" }: PanelProps) {
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [messages]);

  const send = () => {
    if (!text.trim()) return;
    socket.emit("send_message", { text, type: "chat", scope });
    setText("");
  };

  return (
    <div className={`card flex flex-col p-3 ${className}`}>
      <div className="mb-1 text-xs font-bold text-amber-900/80">{title}</div>
      <div ref={box} className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 text-sm">
        {disabledText && <div className="py-4 text-center text-xs text-amber-900/50">{disabledText}</div>}
        {messages.map((m, i) =>
          m.type === "system" ? (
            <div key={i} className="text-center text-xs text-amber-800/60">{m.text}</div>
          ) : m.type === "emoji" ? (
            <div key={i} className={m.senderId === myId ? "text-right" : ""}>
              <span className="text-xs text-amber-900/70">{m.sender}</span>
              <div className="text-3xl leading-none">{m.text}</div>
            </div>
          ) : (
            <div key={i} className={m.senderId === myId ? "text-right" : ""}>
              <span className="text-xs text-amber-900/70">{m.sender}</span>
              <div>
                <span className={`inline-block max-w-[85%] break-words rounded-lg px-2 py-1 ${m.senderId === myId ? "bg-amber-200" : "bg-stone-100"}`}>
                  {m.text}
                </span>
              </div>
            </div>
          ),
        )}
      </div>
      {emojis && (
        <div className="my-2 flex flex-wrap gap-1">
          {EMOJIS.map((e) => (
            <button key={e} className="rounded-lg bg-white/80 px-2 py-1 text-xl hover:bg-white active:scale-90"
              onClick={() => socket.emit("send_message", { text: e, type: "emoji", scope })}>
              {e}
            </button>
          ))}
        </div>
      )}
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input
          className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500 disabled:bg-stone-100"
          value={text}
          maxLength={200}
          disabled={!!disabledText}
          placeholder="메시지 입력…"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-primary px-3 py-2 text-sm" disabled={!!disabledText}>전송</button>
      </form>
    </div>
  );
}

/** 위: 전체 채팅 / 아래: 팀 채팅 (선수 + 그 선수를 응원하는 관전자) */
export default function Chat({ messages, myId, teamTitle, teamDisabled }: {
  messages: ChatMessage[];
  myId: string;
  teamTitle: string;
  teamDisabled?: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ChatPanel title="💬 전체 채팅" scope="all" emojis messages={messages.filter((m) => m.scope !== "team")}
        myId={myId} className="h-72 lg:h-[20rem]" />
      <ChatPanel title={teamTitle} scope="team" messages={messages.filter((m) => m.scope === "team")}
        myId={myId} disabledText={teamDisabled} className="h-56 lg:h-[14rem]" />
    </div>
  );
}
