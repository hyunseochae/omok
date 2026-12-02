import { useState } from "react";

interface Props {
  initialCode: string;
  error: string;
  onCreate: (nickname: string, timeLimit: number) => void;
  onJoin: (code: string, nickname: string) => void;
}

export default function Lobby({ initialCode, error, onCreate, onJoin }: Props) {
  const [nick, setNick] = useState(localStorage.getItem("omok.nick") ?? "");
  const [code, setCode] = useState(initialCode);
  const [timeLimit, setTimeLimit] = useState(30);

  const saveNick = () => localStorage.setItem("omok.nick", nick);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-4">
      <h1 className="text-center text-4xl font-extrabold">⚫ 오목한판 ⚪</h1>
      <p className="text-center text-sm text-amber-900/70">링크 하나로 친구와 바로 한 판!</p>

      <div className="card space-y-3">
        <label className="block text-sm font-semibold">
          닉네임 <span className="font-normal text-amber-900/60">(비우면 랜덤)</span>
          <input
            className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 outline-none focus:border-amber-500"
            value={nick}
            maxLength={12}
            onChange={(e) => setNick(e.target.value)}
          />
        </label>
      </div>

      {initialCode ? null : (
        <div className="card space-y-3">
          <h2 className="font-bold">새 방 만들기</h2>
          <label className="block text-sm">
            턴 제한 시간
            <select
              className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-3 py-2"
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
            >
              <option value={30}>30초 (초과 시 랜덤 착수)</option>
              <option value={60}>60초</option>
              <option value={0}>제한 없음</option>
            </select>
          </label>
          <p className="text-xs text-amber-900/60">규칙: 자유 오목 (3-3 허용, 6목 이상도 승리)</p>
          <button className="btn-primary w-full" onClick={() => { saveNick(); onCreate(nick, timeLimit); }}>
            방 만들기
          </button>
        </div>
      )}

      <div className="card space-y-3">
        <h2 className="font-bold">{initialCode ? "초대받은 방에 입장" : "방 코드로 입장"}</h2>
        <input
          className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-center text-xl font-bold uppercase tracking-widest outline-none focus:border-amber-500"
          value={code}
          maxLength={6}
          placeholder="A3B9"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <button className="btn-primary w-full" disabled={code.trim().length < 4} onClick={() => { saveNick(); onJoin(code, nick); }}>
          입장하기
        </button>
      </div>

      {error && <div className="rounded-xl bg-red-100 p-3 text-center text-sm text-red-700">{error}</div>}
    </div>
  );
}
