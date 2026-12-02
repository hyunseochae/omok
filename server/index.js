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
    players: room.players.map((p) => ({
      clientId: p.clientId,
      nickname: p.nickname,
      color: p.color,
      connected: p.connected,
      isHost: p.clientId === room.hostId,
    })),
  };
}

const broadcast = (room) => io.to(room.id).emit("room_update", publicState(room));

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
  room.status = "playing";
  armTimer(room);
}

const playerOf = (room, clientId) => room.players.find((p) => p.clientId === clientId);

function scheduleCleanup(room) {
  if (room.cleanup) clearTimeout(room.cleanup);
  room.cleanup = null;
  if (room.players.some((p) => p.connected)) return;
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
      timer: null,
      turnDeadline: null,
      cleanup: null,
    };
    const player = { clientId, nickname: cleanNick(nickname), color: 1, connected: true };
    room.players.push(player);
    rooms.set(id, room);
    attach(room, player);
    ack?.({ ok: true, roomId: id });
    broadcast(room);
  });

  socket.on("join_room", ({ roomId, nickname, clientId } = {}, ack) => {
    const room = rooms.get(String(roomId ?? "").toUpperCase().trim());
    if (!room || !clientId) return ack?.({ error: "존재하지 않는 방이에요. 코드를 확인해 주세요." });
    let player = playerOf(room, clientId);
    if (player) {
      attach(room, player); // 재접속
      system(room, `${player.nickname}님이 다시 돌아왔어요.`);
    } else {
      if (room.players.length >= 2) return ack?.({ error: "이미 가득 찬 방이에요." });
      player = { clientId, nickname: cleanNick(nickname), color: 2, connected: true };
      room.players.push(player);
      attach(room, player);
      system(room, `${player.nickname}님이 입장했어요.`);
    }
    ack?.({ ok: true, roomId: room.id });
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

  socket.on("send_message", ({ text, type } = {}) => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p) return;
    const t = String(text ?? "").slice(0, 200);
    if (!t.trim()) return;
    io.to(room.id).emit("message", {
      sender: p.nickname,
      senderId: p.clientId,
      text: t,
      type: type === "emoji" ? "emoji" : "chat",
      ts: Date.now(),
    });
  });

  socket.on("leave_room", () => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p) return;
    socket.leave(room.id);
    p.connected = false;
    p.socketId = null;
    if (room.status === "waiting") {
      room.players = room.players.filter((x) => x !== p);
      if (room.hostId === p.clientId && room.players[0]) {
        room.hostId = room.players[0].clientId;
        room.players[0].color = 1;
      }
    } else if (room.status === "playing") {
      room.status = "finished";
      room.winner = p.color === 1 ? 2 : 1;
      room.winReason = "left";
      clearTimer(room);
    }
    system(room, `${p.nickname}님이 방을 나갔어요.`);
    ctx = null;
    broadcast(room);
    if (!room.players.length) {
      clearTimer(room);
      rooms.delete(room.id);
    } else {
      scheduleCleanup(room);
    }
  });

  socket.on("disconnect", () => {
    const room = getRoom();
    const p = me(room);
    if (!room || !p || p.socketId !== socket.id) return;
    p.connected = false;
    system(room, `${p.nickname}님의 연결이 끊겼어요. 재접속을 기다려요…`);
    broadcast(room);
    scheduleCleanup(room);
  });
});

server.listen(PORT, () => console.log(`오목 서버 실행 중: http://localhost:${PORT}`));
