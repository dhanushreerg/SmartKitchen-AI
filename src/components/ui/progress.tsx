"use client";

import { cn, clamp } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";

/** Animated progress bar used for cooking steps, shopping completion and ingredient readiness. */
export function ProgressBar({
  value,
  label,
  className,
}: {
  value: number;
  label?: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const pct = Math.round(clamp(value) * 100);
  return (
    <div className={cn("w-full", className)}>
      {label && (
        <div className="flex items-center justify-between text-xs font-semibold text-muted">
          <span>{label}</span>
          <span>{pct}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-cream-deep"
      >
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-brand to-brand-deep"
          initial={reduce ? false : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}
