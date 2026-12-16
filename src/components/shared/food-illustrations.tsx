"use client";

import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";

function TomatoIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
      <circle cx="24" cy="26" r="15" fill="#F0543E" stroke="#30231D" strokeWidth="2.2" />
      <path d="M17 22c0-4 3-6 6-6" stroke="#FFC4B8" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M24 11c-3-3-7-2-6 1 3 1 5 0 6 2 1-2 3-1 6-2 1-3-3-4-6-1Z" fill="#5C9E68" stroke="#30231D" strokeWidth="1.8" />
    </svg>
  );
}

function CarrotIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
      <path d="M17 18c4-4 12-3 14 2 2 5-9 19-14 18-4-1-4-16 0-20Z" fill="#F47B43" stroke="#30231D" strokeWidth="2.2" />
      <path d="M26 15c2-5 7-6 8-3-3 3-5 4-8 3Z" fill="#6AA57A" stroke="#30231D" strokeWidth="1.8" />
    </svg>
  );
}

function LeafIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-8 w-8" aria-hidden="true">
      <path d="M12 34C12 20 22 12 36 12C36 26 28 36 12 34Z" fill="#78B584" stroke="#30231D" strokeWidth="2.2" />
      <path d="M13 33C20 27 27 21 34 14" stroke="#30231D" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function AvocadoIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
      <path d="M24 9C18 9 13 18 13 27C13 34.5 18 39 24 39C30 39 35 34.5 35 27C35 18 30 9 24 9Z" fill="#56885E" stroke="#30231D" strokeWidth="2.2" />
      <circle cx="24" cy="27.5" r="5.2" fill="#9C5B34" stroke="#30231D" strokeWidth="1.8" />
    </svg>
  );
}

const FLOATING_ITEMS = [
  { key: "tomato", Icon: TomatoIcon, className: "left-[3%] top-[6%]", delay: 0, duration: 4.6 },
  { key: "carrot", Icon: CarrotIcon, className: "right-[4%] top-[5%]", delay: 0.6, duration: 5.1 },
  { key: "leaf", Icon: LeafIcon, className: "right-[14%] bottom-[7%]", delay: 1.1, duration: 4.4 },
  { key: "avocado", Icon: AvocadoIcon, className: "left-[10%] bottom-[9%]", delay: 0.3, duration: 5.4 },
] as const;

/**
 * Small floating ingredient illustrations for decorating a relatively
 * positioned card. Purely decorative: hidden from assistive tech and inert to pointers.
 */
export function FloatingFood({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {FLOATING_ITEMS.map(({ key, Icon, className: pos, delay, duration }) => (
        <motion.div
          key={key}
          className={cn(
            "absolute rounded-2xl border border-line bg-ivory/90 p-1.5 shadow-[0_10px_25px_rgba(48,35,29,0.10)]",
            pos,
          )}
          animate={reduce ? undefined : { y: [0, -8, 0], rotate: [-4, 4, -4] }}
          transition={{ duration, delay, repeat: Infinity, ease: "easeInOut" }}
        >
          <Icon />
        </motion.div>
      ))}
    </div>
  );
}
