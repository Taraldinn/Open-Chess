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
        "group bg-background relative w-auto cursor-pointer overflow-hidden rounded-full border p-2 px-6 text-center font-semibold",
        className
      )}
      {...props}
    >
      <div className="flex items-center justify-center gap-2">
        <span className="inline-block transition-[transform,opacity] duration-300 group-hover:translate-x-2 group-hover:opacity-0 motion-reduce:transition-none">
          {children}
        </span>
      </div>
      <div className="text-primary absolute inset-0 z-10 flex translate-x-3 items-center justify-center gap-2 opacity-0 transition-[transform,opacity] duration-300 group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none">
        <span>{children}</span>
        <ArrowRight className="size-4" />
      </div>
    </button>
  )
}
