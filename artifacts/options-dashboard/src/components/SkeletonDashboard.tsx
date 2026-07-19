import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";

export function SkeletonDashboard() {
  return (
    <div className="min-h-screen bg-background flex flex-col font-sans p-4 gap-4">
      <header className="flex justify-between items-center h-12 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Skeleton className="w-6 h-6 rounded-sm bg-border/50" />
          <Skeleton className="w-40 h-6 bg-border/50" />
        </div>
        <div className="flex gap-4">
          <Skeleton className="w-24 h-5 bg-border/50" />
          <Skeleton className="w-8 h-8 rounded-sm bg-border/50" />
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
        <div className="lg:col-span-8 flex flex-col gap-4">
          <Skeleton className="w-full h-full min-h-[400px] bg-border/20 rounded-md border border-border" />
        </div>
        
        <div className="lg:col-span-4 flex flex-col gap-4">
          <Card className="flex-1 bg-card border-border rounded-md overflow-hidden p-0 flex flex-col">
            <div className="p-3 border-b border-border bg-[#0f1623]/80">
              <Skeleton className="w-32 h-4 bg-border/50" />
            </div>
            <div className="p-4 flex flex-col gap-3">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="flex justify-between items-center py-2 border-b border-border/30 last:border-0">
                  <div className="flex flex-col gap-1">
                    <Skeleton className="w-16 h-5 bg-border/50" />
                    <Skeleton className="w-24 h-3 bg-border/30" />
                  </div>
                  <div className="flex flex-col gap-1 items-end">
                    <Skeleton className="w-20 h-5 bg-border/50" />
                    <Skeleton className="w-12 h-3 bg-border/30" />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="flex-[1.5] bg-card border-border rounded-md overflow-hidden p-0 flex flex-col">
            <div className="p-3 border-b border-border bg-[#0f1623]/80">
              <Skeleton className="w-40 h-4 bg-border/50" />
            </div>
            <div className="flex-1 flex gap-4 p-4">
              <div className="flex-1 flex flex-col gap-2">
                <Skeleton className="w-full h-6 bg-border/40" />
                {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={`c-${i}`} className="w-full h-8 bg-border/20" />)}
              </div>
              <div className="flex-1 flex flex-col gap-2">
                <Skeleton className="w-full h-6 bg-border/40" />
                {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={`p-${i}`} className="w-full h-8 bg-border/20" />)}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}