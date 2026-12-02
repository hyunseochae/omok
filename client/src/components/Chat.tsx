import { useEffect, useRef, useState } from "react";
import { socket } from "../lib";
import type { ChatMessage } from "../types";

const EMOJIS = ["🔥", "😱", "😂", "👏", "🤔", "😎", "😭", "🥱"];

export default function Chat({ messages, myId }: { messages: ChatMessage[]; myId: string }) {
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [messages]);

  const send = () => {
    if (!text.trim()) return;
    socket.emit("send_message", { text, type: "chat" });
    setText("");
  };

  return (
    <div className="card flex h-72 flex-col p-3 lg:h-[28rem]">
      <div ref={box} className="flex-1 space-y-1 overflow-y-auto pr-1 text-sm">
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
      <div className="my-2 flex flex-wrap gap-1">
        {EMOJIS.map((e) => (
          <button key={e} className="rounded-lg bg-white/80 px-2 py-1 text-xl hover:bg-white active:scale-90"
            onClick={() => socket.emit("send_message", { text: e, type: "emoji" })}>
            {e}
          </button>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input
          className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500"
          value={text}
          maxLength={200}
          placeholder="메시지 입력…"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-primary px-3 py-2 text-sm">전송</button>
      </form>
    </div>
  );
}
