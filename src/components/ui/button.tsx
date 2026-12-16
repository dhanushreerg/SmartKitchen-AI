import { cn } from "@/lib/utils";
import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "warm" | "sage";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand text-ivory shadow-[0_8px_20px_rgba(240,100,36,0.24)] hover:bg-brand-deep",
  secondary: "bg-ink text-ivory shadow-sm hover:bg-[#43322a]",
  outline: "border border-line-strong bg-ivory text-ink hover:border-brand/50 hover:bg-peach/40",
  ghost: "text-muted hover:bg-peach/40 hover:text-ink",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
  warm: "bg-peach text-ink shadow-sm hover:bg-[#ffd3b8]",
  sage: "bg-sage text-sage-ink hover:bg-[#cce0cc]",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 rounded-2xl px-3.5 text-xs",
  md: "h-10 rounded-2xl px-4 text-sm",
  lg: "h-12 rounded-2xl px-6 text-base",
  icon: "h-10 w-10 rounded-2xl",
};

/**
 * Shared button. Every interactive control in the app uses this component so
 * hover lift, press scale and focus rings behave identically on every page.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 font-semibold transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cream disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";

/** Primary call-to-action (orange). */
export function PrimaryButton(props: ButtonProps) {
  return <Button variant="primary" {...props} />;
}

/** Secondary call-to-action (outlined, ivory). */
export function SecondaryButton(props: ButtonProps) {
  return <Button variant="outline" {...props} />;
}
