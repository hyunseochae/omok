import { useRef, useState } from "react";
import type { Color, Hint, Move } from "../types";

const N = 15;
const CELL = 40;
const PAD = 28;
const SIZE_PX = CELL * (N - 1) + PAD * 2;
const STARS = [
  [3, 3], [11, 3], [7, 7], [3, 11], [11, 11],
];

interface Props {
  board: number[][];
  lastMove?: Move;
  winningLine: [number, number][] | null;
  canPlay: boolean;
  myColor: Color | null;
  onPlace: (x: number, y: number) => void;
  /** 관전자 추천 */
  hints?: Hint[];
  hintColor?: Color; // 추천 돌 색 = 지금 둘 차례인 색
  suggest?: boolean; // 관전자가 칸을 눌러 추천할 수 있는지
  myId?: string;
  onSuggest?: (x: number, y: number) => void;
}

export default function Board({ board, lastMove, winningLine, canPlay, myColor, onPlace, hints = [], hintColor = 1, suggest = false, myId, onSuggest }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [pending, setPending] = useState<[number, number] | null>(null); // 터치용 미리보기

  const toCell = (e: React.PointerEvent): [number, number] | null => {
    const r = svgRef.current!.getBoundingClientRect();
    const scale = SIZE_PX / r.width;
    const x = Math.round(((e.clientX - r.left) * scale - PAD) / CELL);
    const y = Math.round(((e.clientY - r.top) * scale - PAD) / CELL);
    if (x < 0 || y < 0 || x >= N || y >= N) return null;
    return [x, y];
  };

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    setHover(toCell(e));
  };

  const onClick = (e: React.PointerEvent) => {
    if (suggest) {
      const c = toCell(e);
      if (c && !board[c[1]][c[0]]) onSuggest?.(c[0], c[1]);
      return;
    }
    if (!canPlay) return;
    const c = toCell(e);
    if (!c || board[c[1]][c[0]]) return;
    if (e.pointerType === "touch") {
      if (pending && pending[0] === c[0] && pending[1] === c[1]) {
        setPending(null);
        onPlace(c[0], c[1]);
      } else {
        setPending(c);
      }
    } else {
      onPlace(c[0], c[1]);
    }
  };

  const ghost = canPlay ? pending ?? hover : suggest ? hover : null;

  // 같은 칸에 여러 명이 추천하면 이름을 합쳐서 표시
  const hintCells = new Map<string, { x: number; y: number; names: string[]; mine: boolean }>();
  for (const h of hints) {
    const k = `${h.x},${h.y}`;
    const cur = hintCells.get(k) ?? { x: h.x, y: h.y, names: [], mine: false };
    cur.names.push(h.nickname);
    if (h.senderId === myId) cur.mine = true;
    hintCells.set(k, cur);
  }
  const win = new Set((winningLine ?? []).map(([x, y]) => `${x},${y}`));
  const px = (i: number) => PAD + i * CELL;

  const stoneFill = (c: number) => (c === 1 ? "url(#blk)" : "url(#wht)");

  return (
    <div className="w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE_PX} ${SIZE_PX}`}
        className="w-full touch-none select-none rounded-xl shadow-lg"
        style={{ background: "#e0b567", cursor: canPlay || suggest ? "pointer" : "default" }}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onPointerUp={onClick}
      >
        <defs>
          <radialGradient id="blk" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#666" />
            <stop offset="100%" stopColor="#111" />
          </radialGradient>
          <radialGradient id="wht" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fff" />
            <stop offset="100%" stopColor="#cfcfcf" />
          </radialGradient>
        </defs>

        {Array.from({ length: N }, (_, i) => (
          <g key={i} stroke="#6b4a1e" strokeWidth={1.2}>
            <line x1={px(0)} y1={px(i)} x2={px(N - 1)} y2={px(i)} />
            <line x1={px(i)} y1={px(0)} x2={px(i)} y2={px(N - 1)} />
          </g>
        ))}
        <rect x={px(0)} y={px(0)} width={CELL * (N - 1)} height={CELL * (N - 1)} fill="none" stroke="#6b4a1e" strokeWidth={2.5} />
        {STARS.map(([x, y]) => (
          <circle key={`${x}${y}`} cx={px(x)} cy={px(y)} r={4} fill="#6b4a1e" />
        ))}

        {board.map((row, y) =>
          row.map((c, x) =>
            c ? (
              <g key={`${x},${y}`}>
                <circle cx={px(x) + 1.5} cy={px(y) + 2.5} r={17} fill="rgba(0,0,0,0.28)" />
                <circle
                  cx={px(x)}
                  cy={px(y)}
                  r={17}
                  fill={stoneFill(c)}
                  stroke={win.has(`${x},${y}`) ? "#e11d48" : c === 2 ? "#999" : "#000"}
                  strokeWidth={win.has(`${x},${y}`) ? 4 : 1}
                />
              </g>
            ) : null,
          ),
        )}

        {[...hintCells.values()].map((h) => {
          const label = h.names.join(", ");
          const w = Math.max(34, label.length * 11 + 10);
          const lx = Math.min(Math.max(px(h.x), w / 2 + 2), SIZE_PX - w / 2 - 2);
          const above = h.y > 1;
          const ly = above ? px(h.y) - 30 : px(h.y) + 30;
          return (
            <g key={`h${h.x},${h.y}`} pointerEvents="none">
              <circle
                cx={px(h.x)}
                cy={px(h.y)}
                r={16}
                fill={stoneFill(hintColor)}
                opacity={0.4}
                stroke={h.mine ? "#2563eb" : "#7c3aed"}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
              <rect x={lx - w / 2} y={ly - 10} width={w} height={20} rx={10} fill="#7c3aed" opacity={0.75} />
              <text x={lx} y={ly + 4} textAnchor="middle" fontSize={12} fontWeight={700} fill="#fff">
                {label}
              </text>
            </g>
          );
        })}

        {lastMove && (
          <circle cx={px(lastMove.x)} cy={px(lastMove.y)} r={5} fill="#ef4444" />
        )}

        {ghost && !board[ghost[1]][ghost[0]] && (
          <circle
            cx={px(ghost[0])}
            cy={px(ghost[1])}
            r={17}
            fill={stoneFill(suggest ? hintColor : myColor ?? 1)}
            opacity={pending ? 0.75 : 0.45}
            stroke={pending ? "#ef4444" : "none"}
            strokeWidth={2}
            strokeDasharray={pending ? "4 3" : undefined}
            pointerEvents="none"
          />
        )}
      </svg>

      {pending && (
        <div className="mt-2 flex gap-2 sm:hidden">
          <button
            className="btn-primary flex-1"
            onClick={() => {
              onPlace(pending[0], pending[1]);
              setPending(null);
            }}
          >
            여기에 착수
          </button>
          <button className="btn-ghost" onClick={() => setPending(null)}>
            취소
          </button>
        </div>
      )}
    </div>
  );
}
