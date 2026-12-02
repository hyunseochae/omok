import { useEffect, useState } from "react";
import { socket } from "../lib";

interface Drop {
  id: number;
  emoji: string;
  left: number;
  size: number;
  dur: number;
  delay: number;
  spin: number;
}

let seq = 0;

/** 관전자가 보낸 👍/👎가 화면 전체에 쏟아지는 효과 */
export default function Reactions() {
  const [drops, setDrops] = useState<Drop[]>([]);

  useEffect(() => {
    const onReaction = ({ emoji }: { emoji: string }) => {
      const batch: Drop[] = Array.from({ length: 10 }, () => ({
        id: ++seq,
        emoji,
        left: Math.random() * 96,
        size: 24 + Math.random() * 30,
        dur: 2.2 + Math.random() * 1.6,
        delay: Math.random() * 0.5,
        spin: (Math.random() - 0.5) * 720,
      }));
      setDrops((d) => [...d, ...batch].slice(-120));
      setTimeout(() => {
        const ids = new Set(batch.map((b) => b.id));
        setDrops((d) => d.filter((x) => !ids.has(x.id)));
      }, 4500);
    };
    socket.on("reaction", onReaction);
    return () => {
      socket.off("reaction", onReaction);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {drops.map((d) => (
        <span
          key={d.id}
          className="absolute top-0"
          style={{
            left: `${d.left}%`,
            fontSize: d.size,
            animation: `emoji-fall ${d.dur}s ${d.delay}s linear both`,
            ["--spin" as string]: `${d.spin}deg`,
          }}
        >
          {d.emoji}
        </span>
      ))}
    </div>
  );
}
