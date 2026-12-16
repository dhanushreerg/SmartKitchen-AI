import { cn } from "@/lib/utils";
import { HTMLAttributes } from "react";

const styles = {
  default: "bg-[#F5ECE2] text-[#5C4D43]",
  success: "bg-[#DDEBDD] text-[#234B30] ring-1 ring-[#C6DEC6]",
  warning: "bg-[#FFE1CF] text-[#8E3C15] ring-1 ring-[#F9CBB0]",
  danger: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  info: "bg-[#FFF1E6] text-[#B44B18] ring-1 ring-[#F9D8C2]",
  purple: "bg-[#FFE1CF] text-[#9A3D14] ring-1 ring-[#F47B43]/30",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: keyof typeof styles }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
