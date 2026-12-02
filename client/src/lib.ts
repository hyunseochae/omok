import { io } from "socket.io-client";

// 배포 시 현재 접속한 도메인으로 자동 연결
export const socket = io();

export const REACTIONS = ["👍", "👎", "👏", "🔥", "😂", "😱", "😭", "❤️", "🎉", "🤯", "🥱", "💩"];

export function getClientId(): string {
  let id = localStorage.getItem("omok.clientId");
  if (!id) {
    id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
    localStorage.setItem("omok.clientId", id);
  }
  return id;
}

// ---- 효과음 (WebAudio, 파일 불필요) ----
let ctx: AudioContext | null = null;
export let muted = localStorage.getItem("omok.muted") === "1";
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem("omok.muted", m ? "1" : "0");
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number) {
  if (muted) return;
  ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}

export const sfx = {
  place: () => tone(220, 0.09, "triangle", 0.5, 0, 90), // 탁!
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, "sine", 0.25, i * 0.12)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, "sine", 0.25, i * 0.15)),
  ping: () => tone(880, 0.1, "sine", 0.15),
};
