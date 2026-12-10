import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";

// Standard 40px panel sub-toolbar aligned across side panels (Changes,
// Highlights, Work, Artifacts, Preview, Browser).
export type PanelBarProps = ComponentProps<"div">;

export function PanelBar({ className, ...props }: PanelBarProps) {
  return (
    <div
      data-slot="panel-bar"
      className={cn(
        "panel-tools flex h-10 shrink-0 items-center justify-between gap-2 border-hairline border-b px-3.5 text-xs",
        className,
      )}
      {...props}
    />
  );
}

// Calm sentence-case section heading, or a bolder page-level heading, with
// optional count/meta and trailing action slot.
export type SectionHeadingProps = {
  children: ReactNode;
  variant?: "section" | "page";
  as?: "h2" | "h3" | "h4" | "div";
  meta?: ReactNode;
  right?: ReactNode;
  className?: string;
};

export function SectionHeading({
  children,
  variant = "section",
  as: Tag = "h2",
  meta,
  right,
  className,
}: SectionHeadingProps) {
  return (
    <div data-slot="section-heading" className={cn("flex items-center justify-between gap-2", className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <Tag
          className={cn(
            "min-w-0 truncate",
            variant === "page" ? "font-semibold text-foreground text-sm" : "font-medium text-muted-foreground text-xs",
          )}
        >
          {children}
        </Tag>
        {meta !== undefined && <span className="shrink-0 text-faint text-xs tabular-nums">{meta}</span>}
      </div>
      {right !== undefined && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
    </div>
  );
}
