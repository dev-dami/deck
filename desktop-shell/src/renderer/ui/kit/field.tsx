import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

// Form controls: a recessed well on --radius-control with a calm hairline,
// a subtle hover edge, and the accent's ring on keyboard focus. Square and
// paper looks flatten .field via styles.css.
export const fieldClass =
  "field w-full rounded-(--radius-control) border border-hairline bg-hover px-3 py-1.5 text-sm text-foreground outline-none transition-[border-color,background-color,box-shadow] placeholder:text-faint hover:border-hairline-strong focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

export const selectClass = cn(fieldClass, "h-8 cursor-pointer py-0 pr-7");

export type InputProps = ComponentProps<"input">;

export function Input({ className, ...props }: InputProps) {
  return <input data-slot="input" className={cn(fieldClass, "h-8", className)} {...props} />;
}

export type SelectProps = ComponentProps<"select">;

export function Select({ className, ...props }: SelectProps) {
  return <select data-slot="select" className={cn(selectClass, className)} {...props} />;
}

export type TextareaProps = ComponentProps<"textarea">;

export function Textarea({ className, ...props }: TextareaProps) {
  return <textarea data-slot="textarea" className={cn(fieldClass, "min-h-20 py-2 leading-relaxed", className)} {...props} />;
}
