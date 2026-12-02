export const SIZE = 15;

export const emptyBoard = () =>
  Array.from({ length: SIZE }, () => Array(SIZE).fill(0));

const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** (x,y)에 막 둔 돌 기준으로 5목 이상이면 승리 라인 좌표 배열, 아니면 null */
export function checkWin(board, x, y) {
  const c = board[y][x];
  if (!c) return null;
  for (const [dx, dy] of DIRS) {
    const line = [[x, y]];
    for (const s of [1, -1]) {
      let nx = x + dx * s;
      let ny = y + dy * s;
      while (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && board[ny][nx] === c) {
        line.push([nx, ny]);
        nx += dx * s;
        ny += dy * s;
      }
    }
    if (line.length >= 5) return line;
  }
  return null;
}
