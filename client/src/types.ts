export type Color = 1 | 2; // 1 흑, 2 백

export interface Player {
  clientId: string;
  nickname: string;
  color: Color;
  connected: boolean;
  isHost: boolean;
  acceptHints: boolean;
}

/** 관전자가 추천한 수 */
export interface Hint {
  x: number;
  y: number;
  senderId: string;
  nickname: string;
}

export interface Move {
  x: number;
  y: number;
  color: Color;
}

export interface RoomState {
  roomId: string;
  rules: "free";
  timeLimit: number;
  status: "waiting" | "playing" | "finished";
  board: number[][];
  turn: Color;
  moves: Move[];
  winner: 0 | 1 | 2;
  winReason: "five" | "resign" | "left" | "draw" | null;
  winningLine: [number, number][] | null;
  undoRequest: { by: string } | null;
  turnDeadline: number | null;
  rematchVotes: string[];
  players: Player[];
  spectators: Spectator[];
}

export interface Spectator {
  clientId: string;
  nickname: string;
  supports: string | null;
}

export interface ChatMessage {
  sender: string;
  senderId?: string;
  text: string;
  type: "chat" | "emoji" | "system";
  scope?: "all" | "team";
  ts: number;
}
