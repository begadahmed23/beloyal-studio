import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return <div className="space-y-4" aria-busy="true">
    <Skeleton className="h-8 w-52" />
    <Skeleton className="h-10 w-32" />
    {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-24 w-full rounded-2xl" />)}
  </div>;
}
