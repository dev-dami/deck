import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

// Grouped inset settings card: a quiet section heading above a framed card
// whose rows are parted by hairlines, each with a title, a description and
// a control on the right. The card is a size container, so a row stacks its
// control under its text when the column is narrow.
export function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 font-semibold text-muted-foreground text-xs tracking-wide">{title}</h2>
      <div
        className={cn(
          "@container divide-y divide-hairline overflow-hidden rounded-(--radius-card) border border-hairline bg-card/80 shadow-card",
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function Row({ title, description, control }: { title: ReactNode; description?: ReactNode; control?: ReactNode }) {
  return (
    <div className="flex min-h-13 flex-col gap-2.5 px-4 py-3.5 @md:flex-row @md:items-center @md:justify-between @md:gap-8" data-slot="settings-row">
      <div className="min-w-0 space-y-0.5">
        <h3 className="font-medium text-foreground text-sm">{title}</h3>
        {description !== undefined && <p className="text-pretty text-muted-foreground text-xs leading-relaxed">{description}</p>}
      </div>
      {control !== undefined && <div className="flex shrink-0 items-center gap-2">{control}</div>}
    </div>
  );
}
