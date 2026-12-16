"use client";

import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";

/** Animated checkbox: the tick draws in and the box fills with brand orange. */
export function AnimatedCheckbox({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cream",
        checked ? "border-brand bg-brand" : "border-line-strong bg-ivory hover:border-brand/60",
        className,
      )}
    >
      <motion.svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5"
        aria-hidden="true"
        initial={false}
        animate={{ scale: checked ? 1 : 0.4, opacity: checked ? 1 : 0 }}
        transition={{ type: "spring", stiffness: 500, damping: 26 }}
      >
        <motion.path
          d="M3 8.5 L6.5 12 L13 4.5"
          fill="none"
          stroke="#FFFCF7"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: checked ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.28 }}
        />
      </motion.svg>
    </button>
  );
}
