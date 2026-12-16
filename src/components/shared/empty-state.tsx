"use client";

import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

export type IllustrationKind = "pantry" | "shopping" | "favorites" | "recipe";

/** Friendly line-art illustrations used by every empty state. */
export function EmptyStateIllustration({ kind = "recipe" }: { kind?: IllustrationKind }) {
  if (kind === "pantry") {
    return (
      <svg viewBox="0 0 120 120" className="h-28 w-28" aria-hidden="true" fill="none">
        <ellipse cx="60" cy="106" rx="42" ry="6" fill="#F5ECE2" />
        <circle cx="44" cy="50" r="13" fill="#F47B43" stroke="#30231D" strokeWidth="2.4" />
        <path d="M44 37c-2-4 1-7 4-6" stroke="#5C9E68" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="76" cy="46" rx="11" ry="13" fill="#FFFCF7" stroke="#30231D" strokeWidth="2.4" />
        <path
          d="M30 62h62l-6 36c-.5 3-2.5 5-5.5 5H41.5c-3 0-5-2-5.5-5L30 62Z"
          fill="#E9C9A6"
          stroke="#30231D"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path d="M24 62h74" stroke="#30231D" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M46 74v18M60 74v18M74 74v18" stroke="#C99A6B" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "shopping") {
    return (
      <svg viewBox="0 0 120 120" className="h-28 w-28" aria-hidden="true" fill="none">
        <ellipse cx="60" cy="108" rx="36" ry="5" fill="#F5ECE2" />
        <path
          d="M20 30h14l10 46h44l8-32H40"
          stroke="#30231D"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M38 52h58l-7 26H45z" fill="#FFE1CF" stroke="#30231D" strokeWidth="2.6" strokeLinejoin="round" />
        <circle cx="50" cy="92" r="6" fill="#F47B43" stroke="#30231D" strokeWidth="2.4" />
        <circle cx="84" cy="92" r="6" fill="#F47B43" stroke="#30231D" strokeWidth="2.4" />
        <circle cx="56" cy="64" r="2.4" fill="#30231D" />
        <circle cx="72" cy="64" r="2.4" fill="#30231D" />
        <path d="M58 72q6 5 12 0" stroke="#30231D" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "favorites") {
    return (
      <svg viewBox="0 0 120 120" className="h-28 w-28" aria-hidden="true" fill="none">
        <ellipse cx="60" cy="88" rx="44" ry="14" fill="#DDEBDD" stroke="#30231D" strokeWidth="2.4" />
        <path
          d="M60 62c-12-9-22-2-18 7 2 4 10 10 18 16 8-6 16-12 18-16 4-9-6-16-18-7Z"
          fill="#F47B43"
          stroke="#30231D"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path d="M46 50l4-6M76 44l4-6M90 58l5-3" stroke="#F06424" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 120" className="h-28 w-28" aria-hidden="true" fill="none">
      <path
        d="M42 28c-3-5 2-8 0-14M60 24c-3-5 2-8 0-14M78 28c-3-5 2-8 0-14"
        stroke="#F47B43"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M26 56h68v20c0 13-10 24-23 24H49c-13 0-23-11-23-24V56Z"
        fill="#F47B43"
        stroke="#30231D"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <rect x="22" y="50" width="76" height="9" rx="4.5" fill="#F06424" stroke="#30231D" strokeWidth="2.6" />
      <path d="M10 60h12M98 60h12" stroke="#30231D" strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="78" r="2.6" fill="#30231D" />
      <circle cx="70" cy="78" r="2.6" fill="#30231D" />
      <path d="M54 86q6 5 12 0" stroke="#30231D" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** Consistent, gently floating empty state used across the application. */
export function EmptyState({
  title,
  description,
  actions,
  kind = "recipe",
  illustration,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  kind?: IllustrationKind;
  illustration?: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-[2rem] border border-dashed border-peach-border bg-ivory/80 px-6 py-12 text-center",
        className,
      )}
    >
      <motion.div
        className="mb-5"
        animate={reduce ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
      >
        {illustration ?? <EmptyStateIllustration kind={kind} />}
      </motion.div>
      <h3 className="text-lg font-bold text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-2.5">{actions}</div>}
    </div>
  );
}
