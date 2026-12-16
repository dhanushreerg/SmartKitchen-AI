import { EmptyState } from "@/components/shared/empty-state";
import { PageLayout } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default function NotFound() {
  return (
    <PageLayout size="narrow">
      <EmptyState
        kind="recipe"
        title="This page isn't on the menu"
        description="The page you're looking for doesn't exist. Head back to the kitchen and keep cooking."
        actions={
          <>
            <Link href="/">
              <Button>Back to Home</Button>
            </Link>
            <Link href="/recipes">
              <Button variant="outline">Explore Recipes</Button>
            </Link>
          </>
        }
      />
    </PageLayout>
  );
}
