import { ArrowRight } from "lucide-react"

import { cn } from "@/lib/utils"

export function InteractiveHoverButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn(
        "group relative inline-flex cursor-pointer touch-manipulation items-center justify-center overflow-hidden rounded-[10px] border border-border bg-background px-4 py-1.5 text-center text-sm font-semibold whitespace-nowrap transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring",
        className
      )}
      {...props}
    >
      <div className="flex items-center justify-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 transition-[transform,opacity] duration-200 group-hover:translate-x-1.5 group-hover:opacity-0 motion-reduce:transition-none">
          {children}
        </span>
      </div>
      <div className="text-primary absolute inset-0 z-10 flex translate-x-2 items-center justify-center gap-1.5 opacity-0 transition-[transform,opacity] duration-200 group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none">
        <span>{children}</span>
        <ArrowRight className="size-3.5 shrink-0" />
      </div>
    </button>
  )
}
