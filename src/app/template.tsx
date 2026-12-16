import { PageTransition } from "@/components/shared/motion";
import type { ReactNode } from "react";

/** Re-mounted on every navigation, so each page gets the same smooth entrance. */
export default function Template({ children }: { children: ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
