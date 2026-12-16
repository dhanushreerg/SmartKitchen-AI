"use client";

import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

type Tone = "orange" | "peach" | "sage";

const TONE_CLASSES: Record<Tone, string> = {
  orange: "bg-brand text-ivory shadow-[0_10px_22px_rgba(240,100,36,0.25)]",
  peach: "bg-peach text-spice",
  sage: "bg-sage text-sage-ink",
};

/** Capability / feature card with icon, copy, optional list and call to action. */
export function FeatureCard({
  icon: Icon,
  title,
  description,
  href,
  cta,
  tone = "orange",
  badge,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  href?: string;
  cta?: string;
  tone?: Tone;
  badge?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.article
      whileHover={reduce ? undefined : { y: -4 }}
      transition={{ type: "spring", stiffness: 380, damping: 26 }}
      className={cn(
        "group flex h-full flex-col justify-between rounded-3xl border border-line bg-ivory p-6 shadow-[0_10px_28px_rgba(48,35,29,0.04)] transition-shadow hover:border-brand/45 hover:shadow-[0_18px_40px_rgba(244,123,67,0.11)]",
        className,
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className={cn("flex h-12 w-12 items-center justify-center rounded-2xl", TONE_CLASSES[tone])}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          {badge}
        </div>
        <h3 className="mt-4 text-lg font-bold text-ink transition-colors group-hover:text-brand-deep">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{description}</p>
        {children}
      </div>
      {href && cta && (
        <Link href={href} className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-brand-deep">
          {cta}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </Link>
      )}
    </motion.article>
  );
}
