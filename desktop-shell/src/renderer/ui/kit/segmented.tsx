import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

// A segmented control (Settings, the side panel's views): equal segments
// in a clear glass capsule, the chosen one a raised pill of brighter glass.
// The pill is the track's own (seg-track, liquidGlass.ts): it slides and
// stretches from one choice to the next.
export const segmentTrack = cva("seg-track liquid-clear relative inline-flex items-center gap-0.5 rounded-full p-[3px]");

export const segmentItem = cva(
  "seg-item flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full outline-none transition-[background-color,color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    defaultVariants: { on: false, size: "default" },
    variants: {
      on: {
        true: "seg-on bg-segment font-medium text-foreground shadow-card inset-shadow-hl",
        false: "text-muted-foreground hover:text-foreground",
      },
      size: {
        default: "h-6 px-3 text-xs",
        sm: "h-5.5 px-2 text-2xs",
      },
    },
  },
);

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  title?: string;
  disabled?: boolean;
};

export type SegmentedProps<T extends string> = {
  value: T;
  options: ReadonlyArray<SegmentOption<T>>;
  onChange: (value: T) => void;
  label?: string;
  size?: NonNullable<VariantProps<typeof segmentItem>["size"]>;
  role?: "radiogroup" | "tablist";
  equal?: boolean;
  disabled?: boolean;
  className?: string;
};

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "default",
  role = "radiogroup",
  equal = true,
  disabled = false,
  className,
}: SegmentedProps<T>) {
  const isTabs = role === "tablist";
  return (
    <div
      data-slot="segmented"
      className={cn(segmentTrack(), "segmented", equal && "inline-grid auto-cols-fr grid-flow-col", disabled && "opacity-50", className)}
      role={role}
      aria-label={label}
      aria-disabled={disabled || undefined}
    >
      {options.map((o) => {
        const on = value === o.value;
        const itemDisabled = disabled || o.disabled === true;
        return (
          <button
            key={o.value}
            type="button"
            role={isTabs ? "tab" : "radio"}
            aria-checked={isTabs ? undefined : on}
            aria-selected={isTabs ? on : undefined}
            title={o.title}
            disabled={itemDisabled}
            onClick={() => {
              if (!itemDisabled) onChange(o.value);
            }}
            className={cn(segmentItem({ on, size }), itemDisabled && "cursor-default")}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
