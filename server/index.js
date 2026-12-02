import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
import { SIZE, emptyBoard, checkWin } from "./game.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });

// ---- 정적 파일 서빙 (client/dist) ----
const dist = path.join(__dirname, "..", "client", "dist");
app.use(express.static(dist));
app.get("/health", (_req, res) => res.send("ok"));
app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));

// ---- 방 관리 ----
const rooms = new Map();
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ADJ = ["용감한", "느긋한", "날쌘", "졸린", "수상한", "행복한", "엉뚱한", "침착한"];
const ANIMAL = ["호랑이", "토끼", "고양이", "너구리", "펭귄", "다람쥐", "곰", "여우"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const randNick = () => `${pick(ADJ)} ${pick(ANIMAL)}`;

function newCode() {
  for (;;) {
    let c = "";
    for (let i = 0; i < 4; i++) c += pick(CODE_CHARS);
    if (!rooms.has(c)) return c;
  }
}

const cleanNick = (n) => String(n ?? "").trim().slice(0, 12) || randNick();

function publicState(room) {
  return {
    roomId: room.id,
    rules: room.rules,
    timeLimit: room.timeLimit,
    status: room.status,
    board: room.board,
    turn: room.turn, // 1 흑, 2 백
    moves: room.moves,
    winner: room.winner, // 0 없음/무승부, 1, 2
    winReason: room.winReason,
    winningLine: room.winningLine,
    undoRequest: room.undoRequest,
    turnDeadline: room.turnDeadline,
    rematchVotes: [...room.rematchVotes],
    spectators: room.spectators
      .filter((x) => x.connected)
      .map((x) => ({ clientId: x.clientId, nickname: x.nickname, supports: x.supports })),
    players: room.players.map((p) => ({
      clientId: p.clientId,
      nickname: p.nickname,
      color: p.color,
      connected: p.connected,
      isHost: p.clientId === room.hostId,
      acceptHints: !!p.acceptHints,
    })),
  };
}

// 관전자 추천: 선수는 "자기 차례 + 추천 받기 ON"일 때만 볼 수 있고, 관전자는 전부 볼 수 있음
function hintsFor(room, m) {
  if (room.status !== "playing") return [];
  const isPlayer = room.players.some((p) => p.clientId === m.clientId);
  if (isPlayer && !(m.color === room.turn && m.acceptHints)) return [];
  return room.hints.map(({ x, y, senderId, nickname }) => ({ x, y, senderId, nickname }));
}

function broadcast(room) {
  io.to(room.id).emit("room_update", publicState(room));
  for (const m of [...room.players, ...room.spectators]) {
    if (m.socketId && m.connected) io.to(m.socketId).emit("hints", hintsFor(room, m));
  }
}

function system(room, text) {
  io.to(room.id).emit("message", { sender: "시스템", text, type: "system", ts: Date.now() });
}

function clearTimer(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  room.turnDeadline = null;
}

function armTimer(room) {
  clearTimer(room);
  if (!room.timeLimit || room.status !== "playing") return;
  room.turnDeadline = Date.now() + room.timeLimit * 1000;
  room.timer = setTimeout(() => {
    if (room.status !== "playing") return;
    // 시간 초과 -> 랜덤 착수
    const empties = [];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!room.board[y][x]) empties.push([x, y]);
    if (!empties.length) return;
    const [x, y] = pick(empties);
    system(room, "시간 초과! 랜덤으로 착수됐어요 🎲");
    applyMove(room, x, y);
  }, room.timeLimit * 1000 + 300);
}

function applyMove(room, x, y) {
  const color = room.turn;
  room.board[y][x] = color;
  room.moves.push({ x, y, color });
  const line = checkWin(room.board, x, y);
  room.undoRequest = null;
  room.hints = [];
  if (line) {
    room.status = "finished";
    room.winner = color;
    room.winReason = "five";
    room.winningLine = line;
    clearTimer(room);
  } else if (room.moves.length >= SIZE * SIZE) {
    room.status = "finished";
    room.winner = 0;
    room.winReason = "draw";
    clearTimer(room);
  } else {
    room.turn = color === 1 ? 2 : 1;
    armTimer(room);
  }
  broadcast(room);
}

function startGame(room) {
  room.board = emptyBoard();
  room.moves = [];
  room.turn = 1;
  room.winner = 0;
  room.winReason = null;
  room.winningLine = null;
  room.undoRequest = null;
  room.rematchVotes = new Set();
  room.hints = [];
  room.status = "playing";
  armTimer(room);
}

const playerOf = (room, clientId) => room.players.find((p) => p.clientId === clientId);
const spectatorOf = (room, clientId) => room.spectators.find((s) => s.clientId === clientId);
const MAX_SPECTATORS = 20;
const REACTIONS = ["👍", "👎", "👏", "🔥", "😂", "😱", "😭", "❤️", "🎉", "🤯", "🥱", "💩"];

// 팀 채팅 방: 선수 + 그 선수를 응원하는 관전자
const teamRoomName = (room, key) => `${room.id}:t:${key}`;
const teamKeyOf = (room, clientId) =>
  playerOf(room, clientId) ? clientId : spectatorOf(room, clientId)?.supports ?? null;

function syncTeam(room, member) {
  const sock = member.socketId && io.sockets.sockets.get(member.socketId);
  if (!sock) return;
  [...sock.rooms].filter((r) => r.startsWith(`${room.id}:t:`)).forEach((r) => sock.leave(r));
  const key = teamKeyOf(room, member.clientId);
  if (key && member.connected) sock.join(teamRoomName(room, key));
}
const syncAllTeams = (room) => [...room.players, ...room.spectators].forEach((m) => syncTeam(room, m));

function scheduleCleanup(room) {
  if (room.cleanup) clearTimeout(room.cleanup);
  room.cleanup = null;
  if ([...room.players, ...room.spectators].some((m) => m.connected)) return;
  room.cleanup = setTimeout(() => {
    clearTimer(room);
    rooms.delete(room.id);
  }, 10 * 60 * 1000);
}

io.on("connection", (socket) => {
  let ctx = null; // { roomId, clientId }

  const getRoom = () => (ctx ? rooms.get(ctx.roomId) : null);
  const me = (room) => (room && ctx ? playerOf(room, ctx.clientId) : null);

  function attach(room, player) {
    player.socketId = socket.id;
    player.connected = true;
    ctx = { roomId: room.id, clientId: player.clientId };
    socket.join(room.id);
    syncTeam(room, player);
    scheduleCleanup(room);
  }

  socket.on("create_room", ({ nickname, clientId, timeLimit } = {}, ack) => {
    if (!clientId) return ack?.({ error: "잘못된 요청이에요." });
    const id = newCode();
    const room = {
      id,
      rules: "free",
      timeLimit: [0, 30, 60].includes(Number(timeLimit)) ? Number(timeLimit) : 30,
      hostId: clientId,
      status: "waiting",
      board: emptyBoard(),
      turn: 1,
      moves: [],
      winner: 0,
      winReason: null,
      winningLine: null,
      undoRequest: null,
      rematchVotes: new Set(),
      players: [],
      spectators: [],
      hints: [],
      timer: null,
      turnDeadline: null,
      cleanup: null,
    };
    const player = { clientId, nickname: cleanNick(nickname), color: 1, connected: true, acceptHints: false };
    room.players.push(player);
    rooms.set(id, room);
    attach(room, player);
    ack?.({ ok: true, roomId: id });
    broadcast(room);
  });

  socket.on("join_room", ({ roomId, nickname, clientId } = {}, ack) => {
    const room = rooms.get(String(roomId ?? "").toUpperCase().trim());
    if (!room || !clientId) return ack?.({ error: "존재하지 않는 방이에요. 코드를 확인해 주세요." });
    let member = playerOf(room, clientId) ?? spectatorOf(room, clientId);
    if (member) {
      attach(room, member); // 재접속
      if (playerOf(room, clientId)) system(room, `${member.nickname}님이 다시 돌아왔어요.`);
    } else if (room.players.length < 2) {
      const color = room.players.some((p) => p.color === 1) ? 2 : 1;
      member = { clientId, nickname: cleanNick(nickname), color, connected: true, acceptHints: false };
      room.players.push(member);
      attach(room, member);
      system(room, `${member.nickname}님이 입장했어요.`);
    } else {
      if (room.spectators.filter((s) => s.connected).length >= MAX_SPECTATORS)
        return ack?.({ error: "관전자 자리가 가득 찼어요." });
      member = { clientId, nickname: cleanNick(nickname), supports: null, connected: true };
      room.spectators.push(member);
      attach(room, member);
      system(room, `${member.nickname}님이 관전자로 입장했어요. 👀`);
    }
    ack?.({ ok: true, roomId: room.id, role: playerOf(room, clientId) ? "player" : "spectator" });
    broadcast(room);
  });

  socket.on("set_support", ({ target } = {}) => {
    const room = getRoom();
    const s = room && ctx ? spectatorOf(room, ctx.clientId) : null;
    if (!s) return;
    s.supports = target && playerOf(room, target) ? target : null;
    syncTeam(room, s);
    broadcast(room);
  });

  socket.on("start_game", () => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || room.hostId !== p.clientId) return;
    if (room.status !== "waiting" || room.players.length < 2) return;
    startGame(room);
    system(room, "게임 시작! 흑돌이 먼저 둡니다.");
    broadcast(room);
  });

  socket.on("place_stone", ({ x, y } = {}) => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || room.status !== "playing") return;
    if (p.color !== room.turn) return;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    if (room.board[y][x]) return;
    applyMove(room, x, y);
  });

  socket.on("request_undo", () => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || room.status !== "playing" || room.undoRequest) return;
    if (!room.moves.some((m) => m.color === p.color)) return;
    room.undoRequest = { by: p.clientId };
    system(room, `${p.nickname}님이 무르기를 요청했어요.`);
    broadcast(room);
  });

  socket.on("respond_undo", ({ accepted } = {}) => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || !room.undoRequest || room.undoRequest.by === p.clientId) return;
    const requester = playerOf(room, room.undoRequest.by);
    room.undoRequest = null;
    if (accepted && requester) {
      while (room.moves.length) {
        const m = room.moves.pop();
        room.board[m.y][m.x] = 0;
        if (m.color === requester.color) break;
      }
      room.turn = requester.color;
      room.hints = [];
      armTimer(room);
      system(room, "무르기 수락! 한 수 되돌렸어요.");
    } else {
      system(room, "무르기가 거절됐어요.");
    }
    broadcast(room);
  });

  socket.on("resign", () => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || room.status !== "playing") return;
    room.status = "finished";
    room.winner = p.color === 1 ? 2 : 1;
    room.winReason = "resign";
    room.winningLine = null;
    room.undoRequest = null;
    clearTimer(room);
    system(room, `${p.nickname}님이 기권했어요.`);
    broadcast(room);
  });

  socket.on("rematch", () => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || room.status !== "finished" || room.players.length < 2) return;
    room.rematchVotes.add(p.clientId);
    if (room.rematchVotes.size >= 2) {
      room.players.forEach((pl) => (pl.color = pl.color === 1 ? 2 : 1)); // 흑백 교대
      startGame(room);
      system(room, "재대결 시작! 흑/백이 바뀌었어요.");
    }
    broadcast(room);
  });

  // 선수: 관전자 추천 받기 스위치
  socket.on("set_hints", ({ enabled } = {}) => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p) return;
    p.acceptHints = !!enabled;
    if (!p.acceptHints && p.color === room.turn) room.hints = [];
    broadcast(room);
  });

  // 관전자: 지금 둘 차례인 선수에게 수 추천 (같은 칸을 다시 누르면 취소)
  socket.on("suggest_move", ({ x, y } = {}) => {
    const room = getRoom();
    const s = room && ctx ? spectatorOf(room, ctx.clientId) : null;
    if (!room || !s || room.status !== "playing") return;
    const target = room.players.find((p) => p.color === room.turn);
    if (!target?.acceptHints) return;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    if (room.board[y][x]) return;
    const prev = room.hints.find((h) => h.senderId === s.clientId);
    room.hints = room.hints.filter((h) => h.senderId !== s.clientId);
    if (!(prev && prev.x === x && prev.y === y)) {
      room.hints.push({ x, y, senderId: s.clientId, nickname: s.nickname });
    }
    broadcast(room);
  });

  // 관전자: 이모티콘 쏟아내기 (👍 👎)
  socket.on("react", ({ emoji } = {}) => {
    const room = getRoom();
    const s = room && ctx ? spectatorOf(room, ctx.clientId) : null;
    if (!room || !s || !REACTIONS.includes(emoji)) return;
    const now = Date.now();
    if (now - (s.lastReact ?? 0) < 250) return;
    s.lastReact = now;
    io.to(room.id).emit("reaction", { emoji, sender: s.nickname });
  });

  socket.on("send_message", ({ text, type, scope } = {}) => {
    const room = getRoom();
    const m = room && ctx ? playerOf(room, ctx.clientId) ?? spectatorOf(room, ctx.clientId) : null;
    if (!room || !m) return;
    const t = String(text ?? "").slice(0, 200);
    if (!t.trim()) return;
    const isTeam = scope === "team";
    const key = isTeam ? teamKeyOf(room, m.clientId) : null;
    if (isTeam && !key) return; // 응원 대상을 고르지 않은 관전자는 팀 채팅 불가
    const payload = {
      sender: m.nickname,
      senderId: m.clientId,
      text: t,
      type: type === "emoji" ? "emoji" : "chat",
      scope: isTeam ? "team" : "all",
      ts: Date.now(),
    };
    io.to(isTeam ? teamRoomName(room, key) : room.id).emit("message", payload);
  });

  socket.on("leave_room", () => {
    const room = getRoom();
    if (!room || !ctx) return;
    const cid = ctx.clientId;
    const p = playerOf(room, cid);
    const sp = spectatorOf(room, cid);
    if (!p && !sp) return;
    const name = (p ?? sp).nickname;
    [...socket.rooms].filter((r) => r === room.id || r.startsWith(`${room.id}:t:`)).forEach((r) => socket.leave(r));
    ctx = null;

    if (sp) {
      room.spectators = room.spectators.filter((x) => x !== sp);
    } else {
      if (room.status === "playing") {
        room.status = "finished";
        room.winner = p.color === 1 ? 2 : 1;
        room.winReason = "left";
        room.winningLine = null;
        clearTimer(room);
      }
      room.undoRequest = null;
      room.hints = [];
      room.rematchVotes = new Set();
      room.players = room.players.filter((x) => x !== p);
      room.spectators.forEach((x) => { if (x.supports === cid) x.supports = null; });
      // 빈 자리는 가장 먼저 들어온 관전자가 이어받음
      const next = room.spectators.find((x) => x.connected);
      if (next) {
        room.spectators = room.spectators.filter((x) => x !== next);
        const color = room.players.some((x) => x.color === 1) ? 2 : 1;
        room.players.push({ clientId: next.clientId, nickname: next.nickname, color, connected: true, socketId: next.socketId, acceptHints: false });
        system(room, `${next.nickname}님이 빈 자리를 이어받아 선수가 됐어요!`);
      }
      if (!room.players.some((x) => x.clientId === room.hostId)) room.hostId = room.players[0]?.clientId ?? null;
      if (room.status === "waiting") room.players.forEach((x, i) => (x.color = i === 0 ? 1 : 2));
    }
    system(room, `${name}님이 방을 나갔어요.`);
    syncAllTeams(room);
    broadcast(room);
    if (![...room.players, ...room.spectators].some((m) => m.connected)) {
      clearTimer(room);
      if (room.cleanup) clearTimeout(room.cleanup);
      rooms.delete(room.id);
    } else {
      scheduleCleanup(room);
    }
  });

  socket.on("disconnect", () => {
    const room = getRoom();
    const m = room && ctx ? playerOf(room, ctx.clientId) ?? spectatorOf(room, ctx.clientId) : null;
    if (!room || !m || m.socketId !== socket.id) return;
    m.connected = false;
    if (playerOf(room, m.clientId)) system(room, `${m.nickname}님의 연결이 끊겼어요. 재접속을 기다려요…`);
    broadcast(room);
    scheduleCleanup(room);
  });
});

server.listen(PORT, () => console.log(`오목 서버 실행 중: http://localhost:${PORT}`));
