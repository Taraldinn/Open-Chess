import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function LoginLoading() {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 sm:py-20" aria-busy="true" aria-label="Loading sign in">
      <Skeleton className="mb-4 h-8 w-20" />
      <Card>
        <CardHeader className="items-center space-y-2 text-center">
          <Skeleton className="mb-1 size-8 rounded-md" />
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}
