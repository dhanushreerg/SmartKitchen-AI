import { LoadingAnimation } from "@/components/shared/motion";
import { PageLayout } from "@/components/shared/page-layout";

export default function Loading() {
  return (
    <PageLayout>
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoadingAnimation />
      </div>
    </PageLayout>
  );
}
