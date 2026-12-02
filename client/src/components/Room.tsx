import { useEffect, useState } from "react";
import Board from "./Board";
import Chat from "./Chat";
import { muted, REACTIONS, setMuted, socket } from "../lib";
import Reactions from "./Reactions";
import type { ChatMessage, Hint, RoomState } from "../types";

const colorName = (c: number) => (c === 1 ? "흑돌 ⚫" : "백돌 ⚪");

function useCountdown(deadline: number | null) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!deadline) return setLeft(null);
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [deadline]);
  return left;
}

export default function Room({ room, messages, hints, myId, onLeave }: {
  room: RoomState;
  messages: ChatMessage[];
  hints: Hint[];
  myId: string;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [mute, setMute] = useState(muted);
  const left = useCountdown(room.turnDeadline);

  const me = room.players.find((p) => p.clientId === myId);
  const opp = room.players.find((p) => p.clientId !== myId);
  const myColor = me?.color ?? null;
  const isSpectator = !me;
  const spec = room.spectators.find((x) => x.clientId === myId);
  const [p1, p2] = room.players; // 흑/백이 아니라 입장 순서 (선수 카드 표시용)
  const supporters = (id: string) => room.spectators.filter((x) => x.supports === id);
  const neutral = room.spectators.filter((x) => !x.supports);
  const supportTarget = spec?.supports ? room.players.find((x) => x.clientId === spec.supports) : undefined;
  const turnPlayer = room.players.find((x) => x.color === room.turn);
  const canSuggest = isSpectator && room.status === "playing" && !!turnPlayer?.acceptHints;
  const myTurn = room.status === "playing" && myColor === room.turn;
  const link = `${location.origin}/?room=${room.roomId}`;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      window.prompt("복사해서 친구에게 보내주세요", text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const undoMine = room.undoRequest?.by === myId;
  const undoForMe = !!me && room.undoRequest && !undoMine;
  const iVoted = room.rematchVotes.includes(myId);

  let banner = "";
  if (room.status === "playing") {
    const cur = room.players.find((x) => x.color === room.turn);
    banner = isSpectator ? `${cur?.nickname ?? ""}님 차례` : myTurn ? "내 차례예요!" : `${opp?.nickname ?? "상대"}님 차례`;
  }
  if (room.status === "finished") {
    if (room.winner === 0) banner = "무승부!";
    else if (isSpectator) {
      banner = `🏆 ${room.players.find((x) => x.color === room.winner)?.nickname ?? ""}님 승리!`;
    } else {
      const reason = room.winReason === "resign" ? " (상대 기권)" : room.winReason === "left" ? " (상대 퇴장)" : "";
      banner = room.winner === myColor ? `🎉 승리!${reason}` : `😢 패배...${reason}`;
    }
  }

  return (
    <div className="mx-auto max-w-5xl p-3 sm:p-6">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-extrabold">오목한판</h1>
          <span className="rounded-lg bg-amber-200 px-2 py-1 text-sm font-bold tracking-widest">{room.roomId}</span>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost px-3 py-1 text-sm" onClick={() => { setMuted(!mute); setMute(!mute); }}>
            {mute ? "🔇" : "🔊"}
          </button>
          <button className="btn-ghost px-3 py-1 text-sm" onClick={() => { socket.emit("leave_room"); onLeave(); }}>
            나가기
          </button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div>
          {/* 플레이어 바 */}
          <div className="mb-2 grid grid-cols-2 gap-2 text-sm">
            {(isSpectator ? [p1, p2] : [opp, me]).map((p, i) => (
              <div key={i} className={`card p-3 ${p && room.status === "playing" && room.turn === p.color ? "ring-2 ring-amber-600" : ""}`}>
                {p ? (
                  <>
                    <div className="font-bold">{p.nickname}{p.clientId === myId && " (나)"}{p.isHost && " 👑"}</div>
                    <div className="text-xs text-amber-900/70">
                      {room.status === "waiting" ? "" : colorName(p.color)} {!p.connected && "· 연결 끊김"}
                    </div>
                    <div className="text-[11px] text-amber-800/80">
                      {p.acceptHints ? "💡 관전자 추천 받는 중" : "🚫 추천 안 받음"}
                    </div>
                    {supporters(p.clientId).length > 0 && (
                      <div className="mt-1 text-[11px] leading-tight text-amber-800/80">
                        📣 {supporters(p.clientId).map((x) => x.nickname).join(", ")}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-amber-900/50">친구를 기다리는 중…</div>
                )}
              </div>
            ))}
          </div>

          {isSpectator && p1 && p2 && (
            <div className="card mb-2 space-y-2 p-3 text-sm">
              <div className="font-bold">
                👀 {p1.nickname} : {p2.nickname} 대전중입니다. 응원할 사람을 선택하세요
              </div>
              <div className="flex flex-wrap gap-2">
                {[p1, p2].map((p) => (
                  <button key={p.clientId}
                    className={spec?.supports === p.clientId ? "btn-primary px-3 py-1" : "btn-ghost px-3 py-1"}
                    onClick={() => socket.emit("set_support", { target: p.clientId })}>
                    {p.nickname}
                  </button>
                ))}
                <button className={!spec?.supports ? "btn-primary px-3 py-1" : "btn-ghost px-3 py-1"}
                  onClick={() => socket.emit("set_support", { target: null })}>
                  선택 안함
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {REACTIONS.map((e) => (
                  <button key={e} className="btn-ghost px-2 py-1 text-xl" onClick={() => socket.emit("react", { emoji: e })}>
                    {e}
                  </button>
                ))}
                <span className="w-full text-xs text-amber-900/70">
                  {room.status !== "playing"
                    ? "눌러서 이모티콘을 쏟아부어요!"
                    : canSuggest
                      ? `💡 판 위의 빈 칸을 눌러 ${turnPlayer?.nickname}님에게 수를 추천해 보세요 (한 번 더 누르면 취소)`
                      : `🚫 ${turnPlayer?.nickname}님은 추천을 받지 않아요`}
                </span>
              </div>
            </div>
          )}
          {room.spectators.length > 0 && (
            <div className="mb-2 px-1 text-[11px] leading-tight text-amber-900/70">
              👀 관전 {room.spectators.length}명
              {neutral.length > 0 && <> · 응원 없음: {neutral.map((x) => x.nickname).join(", ")}</>}
            </div>
          )}
          {room.status === "waiting" ? (
            <div className="card space-y-3 text-center">
              <h2 className="text-lg font-bold">대기실</h2>
              <p className="text-sm">친구에게 초대 링크를 보내세요!</p>
              <div className="break-all rounded-lg bg-amber-50 p-2 text-sm">{link}</div>
              <div className="flex justify-center gap-2">
                <button className="btn-primary" onClick={() => copy(link)}>{copied ? "복사됨 ✓" : "초대 링크 복사"}</button>
                <button className="btn-ghost" onClick={() => copy(room.roomId)}>코드 복사</button>
              </div>
              {me?.isHost ? (
                <button className="btn-primary w-full" disabled={room.players.length < 2}
                  onClick={() => socket.emit("start_game")}>
                  {room.players.length < 2 ? "친구가 들어오면 시작할 수 있어요" : "게임 시작"}
                </button>
              ) : (
                <p className="text-sm text-amber-900/70">방장이 시작하기를 기다리는 중…</p>
              )}
            </div>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between rounded-xl bg-white/70 px-4 py-2 font-bold">
                <span>{banner}</span>
                <span className="flex items-center gap-3 text-sm">
                  <span className="text-amber-900/80">
                    {room.status === "finished" ? `총 ${room.moves.length}수` : `${room.moves.length}수째`}
                  </span>
                  {room.status === "playing" && left !== null && (
                    <span className={left <= 10 ? "text-red-600" : ""}>⏱ {left}s</span>
                  )}
                </span>
              </div>
              <Board
                board={room.board}
                lastMove={room.moves[room.moves.length - 1]}
                winningLine={room.winningLine}
                canPlay={myTurn}
                myColor={myColor}
                onPlace={(x, y) => socket.emit("place_stone", { x, y })}
                hints={hints}
                hintColor={room.turn}
                suggest={canSuggest}
                myId={myId}
                onSuggest={(x, y) => socket.emit("suggest_move", { x, y })}
              />
              {me && (
                <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl bg-white/70 px-4 py-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    role="switch"
                    className="peer sr-only"
                    checked={me.acceptHints}
                    onChange={(e) => socket.emit("set_hints", { enabled: e.target.checked })}
                  />
                  <span className="relative h-6 w-11 rounded-full bg-stone-300 transition peer-checked:bg-amber-600 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
                  💡 관전자 추천 받기 {me.acceptHints ? "(켜짐)" : "(꺼짐)"}
                </label>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {room.status === "playing" && !isSpectator && (
                  <>
                    <button className="btn-ghost" disabled={!!room.undoRequest || !room.moves.some((m) => m.color === myColor)}
                      onClick={() => socket.emit("request_undo")}>
                      무르기 요청
                    </button>
                    <button className="btn-ghost" onClick={() => confirm("정말 기권할까요?") && socket.emit("resign")}>
                      기권
                    </button>
                  </>
                )}
                {room.status === "finished" && !isSpectator && (
                  <button className="btn-primary" disabled={iVoted || room.players.length < 2}
                    onClick={() => socket.emit("rematch")}>
                    {iVoted ? "상대 수락 대기 중…" : "다시 하기 (흑/백 교대)"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <Chat
          messages={messages}
          myId={myId}
          teamTitle={
            isSpectator
              ? supportTarget ? `📣 ${supportTarget.nickname} 팀 채팅 (응원단끼리)` : "📣 팀 채팅"
              : "📣 내 팀 채팅 (나 + 응원단)"
          }
          teamDisabled={isSpectator && !supportTarget ? "응원할 사람을 선택하면 팀 채팅을 쓸 수 있어요." : undefined}
        />
      </div>

      <Reactions />
      {undoMine && (
        <div className="fixed inset-x-0 bottom-4 mx-auto w-fit rounded-xl bg-stone-800 px-4 py-2 text-sm text-white shadow-lg">
          무르기 요청을 보냈어요. 상대의 응답을 기다리는 중…
        </div>
      )}
      {undoForMe && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4">
          <div className="card w-full max-w-xs space-y-3 text-center">
            <p className="font-bold">{opp?.nickname}님이 무르기를 요청했어요.</p>
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={() => socket.emit("respond_undo", { accepted: true })}>수락</button>
              <button className="btn-ghost flex-1" onClick={() => socket.emit("respond_undo", { accepted: false })}>거절</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
