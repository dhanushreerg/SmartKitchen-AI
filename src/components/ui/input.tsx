import { cn } from "@/lib/utils";
import { InputHTMLAttributes, forwardRef } from "react";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-10 w-full rounded-2xl border border-[#E8D8C8] bg-[#FFFCF7] px-3.5 text-sm text-[#30231D] outline-none ring-[#F47B43]/30 placeholder:text-[#9E8E83] focus:border-[#F47B43] focus:ring-2",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#76675D]",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-[96px] w-full rounded-2xl border border-[#E8D8C8] bg-[#FFFCF7] px-3.5 py-2.5 text-sm text-[#30231D] outline-none ring-[#F47B43]/30 placeholder:text-[#9E8E83] focus:border-[#F47B43] focus:ring-2",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-10 w-full rounded-2xl border border-[#E8D8C8] bg-[#FFFCF7] px-3.5 text-sm text-[#30231D] outline-none focus:border-[#F47B43] focus:ring-2 focus:ring-[#F47B43]/30",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
