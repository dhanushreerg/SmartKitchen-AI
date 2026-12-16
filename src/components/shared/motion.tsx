"use client";

import { cn } from "@/lib/utils";
import { MotionConfig, motion, useReducedMotion, type Variants } from "framer-motion";
import type { ReactNode } from "react";

/** Shared easing curve for every entrance animation in the app. */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const fadeUpVariants: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.42, ease: EASE_OUT } },
};

const staggerVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

/** Mount once at the root: honours the OS reduced-motion setting for every motion component. */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Soft fade + slide-up when the route changes (used by app/template.tsx). */
export function PageTransition({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/** Fades and slides a block in the first time it scrolls into view. */
export function AnimatedSection({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/** Container that staggers its `StaggerItem` children when mounted. */
export function StaggerGroup({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      variants={staggerVariants}
      initial={reduce ? false : "hidden"}
      animate="show"
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div variants={fadeUpVariants} className={className}>
      {children}
    </motion.div>
  );
}

/** Friendly "cooking" indicator: a pot with rising steam. Used for every AI or data loading state. */
export function LoadingAnimation({
  label = "Cooking up something delicious…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div role="status" aria-live="polite" className={cn("flex flex-col items-center gap-4 text-center", className)}>
      <div className="relative h-20 w-24" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute bottom-[68%] h-6 w-2.5 rounded-full bg-brand/45 blur-[1px]"
            style={{ left: `${26 + i * 16}%` }}
            animate={reduce ? undefined : { y: [0, -14, -26], opacity: [0, 0.9, 0] }}
            transition={{ duration: 1.8, delay: i * 0.45, repeat: Infinity, ease: "easeOut" }}
          />
        ))}
        <motion.div
          className="absolute bottom-0 left-1/2 h-12 w-20 -translate-x-1/2 rounded-b-[2rem] rounded-t-xl bg-brand shadow-[0_10px_22px_rgba(240,100,36,0.3)]"
          animate={reduce ? undefined : { scaleX: [1, 1.03, 1], y: [0, -2, 0] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        >
          <span className="absolute -left-3 top-3 h-2.5 w-4 rounded-full bg-brand-deep" />
          <span className="absolute -right-3 top-3 h-2.5 w-4 rounded-full bg-brand-deep" />
        </motion.div>
      </div>
      <p className="text-sm font-semibold text-ink">{label}</p>
      <div className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-brand"
            animate={reduce ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
            transition={{ duration: 1, delay: i * 0.15, repeat: Infinity }}
          />
        ))}
      </div>
    </div>
  );
}
