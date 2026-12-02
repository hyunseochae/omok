import { useEffect, useRef, useState } from "react";
import Lobby from "./components/Lobby";
import Room from "./components/Room";
import { getClientId, sfx, socket } from "./lib";
import type { ChatMessage, Hint, RoomState } from "./types";

const clientId = getClientId();
const urlCode = (new URLSearchParams(location.search).get("room") ?? "").toUpperCase();

export default function App() {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hints, setHints] = useState<Hint[]>([]);
  const [error, setError] = useState("");
  const prev = useRef<RoomState | null>(null);
  const roomIdRef = useRef<string | null>(sessionStorage.getItem("omok.room"));

  useEffect(() => {
    // 새로고침/재연결 시 자동 재입장
    const rejoin = () => {
      const id = roomIdRef.current;
      if (!id) return;
      socket.emit("join_room", { roomId: id, clientId, nickname: localStorage.getItem("omok.nick") ?? "" },
        (res: { error?: string }) => {
          if (res?.error) {
            roomIdRef.current = null;
            sessionStorage.removeItem("omok.room");
            setRoom(null);
          }
        });
    };
    socket.on("connect", rejoin);
    if (socket.connected) rejoin();

    socket.on("room_update", (r: RoomState) => {
      const p = prev.current;
      if (p && r.moves.length > p.moves.length) sfx.place();
      if (p && p.status !== "finished" && r.status === "finished") {
        const mine = r.players.find((x) => x.clientId === clientId)?.color;
        if (mine && r.winner === mine) sfx.win();
        else if (mine && r.winner) sfx.lose();
      }
      // 응원 대상/팀이 바뀌면 이전 팀 채팅은 비움
      const teamKey = (s: RoomState | null) =>
        !s ? null : s.players.some((x) => x.clientId === clientId) ? clientId : s.spectators.find((x) => x.clientId === clientId)?.supports ?? null;
      if (teamKey(p) !== teamKey(r)) setMessages((ms) => ms.filter((m) => m.scope !== "team"));
      prev.current = r;
      setRoom(r);
    });
    socket.on("hints", (h: Hint[]) => setHints(h));
    socket.on("message", (m: ChatMessage) => {
      if (m.type !== "system" && m.senderId !== clientId) sfx.ping();
      setMessages((ms) => [...ms.slice(-199), m]);
    });
    return () => {
      socket.off("connect", rejoin);
      socket.off("room_update");
      socket.off("message");
      socket.off("hints");
    };
  }, []);

  const enter = (res: { error?: string; roomId?: string }) => {
    if (res.error) return setError(res.error);
    setError("");
    roomIdRef.current = res.roomId ?? null;
    sessionStorage.setItem("omok.room", res.roomId!);
    history.replaceState(null, "", "/");
  };

  if (room) {
    return (
      <Room
        room={room}
        messages={messages}
        hints={hints}
        myId={clientId}
        onLeave={() => {
          roomIdRef.current = null;
          sessionStorage.removeItem("omok.room");
          prev.current = null;
          setRoom(null);
          setMessages([]);
          setHints([]);
        }}
      />
    );
  }

  return (
    <Lobby
      initialCode={urlCode}
      error={error}
      onCreate={(nickname, timeLimit) => socket.emit("create_room", { nickname, clientId, timeLimit }, enter)}
      onJoin={(code, nickname) => socket.emit("join_room", { roomId: code, nickname, clientId }, enter)}
    />
  );
}
