"use client";

import { EmptyState } from "@/components/shared/empty-state";
import { PageLayout } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useEffect } from "react";

/** Friendly error boundary. Keeps the global navigation so users can always get back home. */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PageLayout size="narrow">
      <EmptyState
        kind="recipe"
        title="Something spilled in the kitchen"
        description="We hit an unexpected problem loading this page. Your pantry and recipes are safe. Try again, or head back home."
        actions={
          <>
            <Button onClick={() => reset()}>Try again</Button>
            <Link href="/">
              <Button variant="outline">Back to Home</Button>
            </Link>
          </>
        }
      />
    </PageLayout>
  );
}
