import { type ComponentType, type ReactNode, type SVGProps, useId } from "react";

export type IconTone = "outline" | "hierarchical" | "solid";

export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number | string | undefined;
  active?: boolean | undefined;
  tone?: IconTone | undefined;
  strokeWidth?: number | undefined;
  weight?: string | undefined;
};

export type IconType = ComponentType<IconProps>;

export function resolveTone(props: Pick<IconProps, "active" | "tone" | "weight">): IconTone {
  if (props.tone !== undefined) return props.tone;
  if (props.weight === "fill") return "solid";
  if (props.weight === "duotone" || props.active === true) return "hierarchical";
  return "outline";
}

export function resolveStrokeWidth(props: Pick<IconProps, "strokeWidth" | "weight">): number {
  if (props.strokeWidth !== undefined) return props.strokeWidth;
  if (props.weight === "bold") return 1.85;
  if (props.weight === "light" || props.weight === "thin") return 1.25;
  return 1.5;
}

export function layerOpacity(tone: IconTone): number | null {
  if (tone === "hierarchical") return 0.16;
  if (tone === "solid") return 0.95;
  return null;
}

export interface IconSvgProps extends IconProps {
  children: ReactNode;
}

// Root 16x16 optical-grid SVG wrapper. Every glyph shares 1.5px default stroke,
// round caps and joins, and aria-hidden unless explicitly labelled.
export function IconSvg({
  size = "1em",
  active: _active,
  tone: _tone,
  strokeWidth,
  weight,
  children,
  ...rest
}: IconSvgProps) {
  const sw = resolveStrokeWidth({ strokeWidth, weight });
  const labelled = rest["aria-label"] !== undefined || rest["aria-labelledby"] !== undefined;
  const ariaHidden = labelled ? rest["aria-hidden"] : (rest["aria-hidden"] ?? true);
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={ariaHidden}
      {...rest}
    >
      {children}
    </svg>
  );
}

// Enclosable glyph with SF Symbols 2-layer hierarchical depth:
// - outline: crisp strokes only
// - hierarchical (active / duotone): 16% tinted fill under crisp strokes
// - solid (fill): 95% solid silhouette with optional transparent interior cutout
export function DepthIcon({
  props,
  fillShape,
  strokeShape,
  cutout,
  detail,
}: {
  props: IconProps;
  fillShape: ReactNode;
  strokeShape: ReactNode;
  // Interior geometry knocked out when tone === "solid" (rendered as normal
  // strokes in outline/hierarchical modes).
  cutout?: ReactNode;
  // Extra strokes drawn outside the fill silhouette in every tone.
  detail?: ReactNode;
}) {
  const tone = resolveTone(props);
  const sw = resolveStrokeWidth(props);
  const maskId = useId();
  const isSolidCutout = tone === "solid" && cutout !== undefined;

  return (
    <IconSvg {...props}>
      {isSolidCutout ? (
        <>
          <defs>
            <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="16" height="16">
              <rect x="0" y="0" width="16" height="16" fill="white" stroke="none" />
              <g stroke="black" fill="none" strokeWidth={Math.max(sw, 1.5)} strokeLinecap="round" strokeLinejoin="round">
                {cutout}
              </g>
            </mask>
          </defs>
          <g fill="currentColor" fillOpacity={0.95} stroke="currentColor" strokeWidth={sw} mask={`url(#${maskId})`}>
            {fillShape}
          </g>
          {detail}
        </>
      ) : (
        <>
          {tone === "hierarchical" && (
            <g fill="currentColor" fillOpacity={0.16} stroke="none">
              {fillShape}
            </g>
          )}
          {tone === "solid" && (
            <g fill="currentColor" fillOpacity={0.95} stroke="none">
              {fillShape}
            </g>
          )}
          {strokeShape}
          {cutout}
          {detail}
        </>
      )}
    </IconSvg>
  );
}
