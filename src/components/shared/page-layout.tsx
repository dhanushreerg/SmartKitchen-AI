import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** Standard page frame: consistent max width, gutters and vertical rhythm. */
export function PageLayout({
  children,
  className,
  size = "wide",
}: {
  children: ReactNode;
  className?: string;
  size?: "narrow" | "wide";
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full space-y-8 px-4 py-8 sm:px-6 lg:px-8",
        size === "narrow" ? "max-w-3xl" : "max-w-7xl",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Consistent page heading: eyebrow, title, description and optional actions. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0 max-w-2xl">
        {eyebrow && (
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-deep">{eyebrow}</p>
        )}
        <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{title}</h1>
        {description && (
          <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  );
}
