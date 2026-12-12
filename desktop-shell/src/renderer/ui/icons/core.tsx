import { DepthIcon, type IconProps, IconSvg, resolveTone } from "./base";

export function ArrowDown(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M8 2.5V13.25" />
      <path d="M3.75 9.25L8 13.5L12.25 9.25" />
    </IconSvg>
  );
}

export function ArrowUp(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M8 13.5V2.75" />
      <path d="M3.75 6.75L8 2.5L12.25 6.75" />
    </IconSvg>
  );
}

export function ArrowLeft(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M13.5 8H2.75" />
      <path d="M6.75 3.75L2.5 8L6.75 12.25" />
    </IconSvg>
  );
}

export function ArrowRight(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.5 8H13.25" />
      <path d="M9.25 3.75L13.5 8L9.25 12.25" />
    </IconSvg>
  );
}

export function ArrowDownToLine(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      <path d="M8 2.25V10.5" />
      <path d="M4.5 7.25L8 10.75L11.5 7.25" />
      <path d="M3 13.75H13" strokeOpacity={tone === "hierarchical" ? 0.5 : 1} />
    </IconSvg>
  );
}

export function CornerDownLeft(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M12.5 3.5V7.75C12.5 9.13 11.38 10.25 10 10.25H3.25" />
      <path d="M6.25 7.25L3.25 10.25L6.25 13.25" />
    </IconSvg>
  );
}

export function CornerDownRight(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M3.5 3.5V7.75C3.5 9.13 4.62 10.25 6 10.25H12.75" />
      <path d="M9.75 7.25L12.75 10.25L9.75 13.25" />
    </IconSvg>
  );
}

export function Undo2(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M6 4L2.75 7.25L6 10.5" />
      <path d="M3.25 7.25H9.5C11.43 7.25 13 8.59 13 10.25C13 11.91 11.43 13.25 9.5 13.25H7.25" />
    </IconSvg>
  );
}

export function RefreshCw(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M13.25 8A5.25 5.25 0 1 1 11.8 4.35L13.5 6" />
      <path d="M13.5 2.75V6H10.25" />
    </IconSvg>
  );
}

export function RotateCcw(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.75 8A5.25 5.25 0 1 0 4.2 4.35L2.5 6" />
      <path d="M2.5 2.75V6H5.75" />
    </IconSvg>
  );
}

export function ChevronDown(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M3.75 6L8 10.25L12.25 6" />
    </IconSvg>
  );
}

export function ChevronRight(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M6 3.75L10.25 8L6 12.25" />
    </IconSvg>
  );
}

export function ChevronsDownUp(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M4.5 3.25L8 6.5L11.5 3.25" />
      <path d="M4.5 12.75L8 9.5L11.5 12.75" />
    </IconSvg>
  );
}

export function ChevronsUpDown(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M4.5 6.25L8 3L11.5 6.25" />
      <path d="M4.5 9.75L8 13L11.5 9.75" />
    </IconSvg>
  );
}

export function ExternalLink(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <rect
          x="2.5"
          y="3.5"
          width="10"
          height="10"
          rx="1.5"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <path d="M12.5 9V12C12.5 12.83 11.83 13.5 11 13.5H4C3.17 13.5 2.5 12.83 2.5 12V5C2.5 4.17 3.17 3.5 4 3.5H7" />
      <path d="M9.5 2.5H13.5V6.5" />
      <path d="M13.25 2.75L7.5 8.5" />
    </IconSvg>
  );
}

export function Check(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M3 8.35L6.3 11.7L13 4.5" />
    </IconSvg>
  );
}

export function Checks(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      <path d="M1.75 8.5L4.6 11.5L10.25 5" />
      <path d="M7.25 10.25L8.5 11.5L14.25 5" strokeOpacity={tone === "hierarchical" ? 0.5 : 1} />
    </IconSvg>
  );
}

export function Plus(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M8 3V13" />
      <path d="M3 8H13" />
    </IconSvg>
  );
}

export function Minus(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M3 8H13" />
    </IconSvg>
  );
}

export function X(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M3.75 3.75L12.25 12.25" />
      <path d="M12.25 3.75L3.75 12.25" />
    </IconSvg>
  );
}

export function Ellipsis(props: IconProps) {
  return (
    <IconSvg {...props}>
      <circle cx="3.5" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="8" r="1.15" fill="currentColor" stroke="none" />
    </IconSvg>
  );
}

export function Search(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <circle
          cx="7.1"
          cy="7.1"
          r="4.6"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <circle cx="7.1" cy="7.1" r="4.6" />
      <path d="M10.5 10.5L13.75 13.75" />
    </IconSvg>
  );
}

export function Circle(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="5.75" />;
  return <DepthIcon props={props} fillShape={ring} strokeShape={ring} />;
}

export function CircleDot(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="5.75" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={<path d="M8 8H8.01" strokeWidth={3.1} />}
    />
  );
}

export function CircleDashed(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <circle
          cx="8"
          cy="8"
          r="5.75"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <circle cx="8" cy="8" r="5.75" strokeDasharray="2.1 2.416" />
    </IconSvg>
  );
}

export function CircleCheck(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={<path d="M5.4 8.2L7.15 10L10.75 6.2" />}
    />
  );
}

export function CircleAlert(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={
        <>
          <path d="M8 5V8.35" />
          <path d="M8 10.9H8.01" strokeWidth={1.9} />
        </>
      }
    />
  );
}

export function XCircle(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={
        <>
          <path d="M5.75 5.75L10.25 10.25" />
          <path d="M10.25 5.75L5.75 10.25" />
        </>
      }
    />
  );
}

export function Loader2(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M8 2.25A5.75 5.75 0 1 1 3.93 3.93" />
    </IconSvg>
  );
}

export function Info(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={
        <>
          <path d="M8 7.5V11" />
          <path d="M8 5.1H8.01" strokeWidth={1.9} />
        </>
      }
    />
  );
}

export function Play(props: IconProps) {
  const shape = (
    <path d="M4.75 3.35C4.75 2.75 5.4 2.4 5.9 2.7L12.75 7.35C13.2 7.65 13.2 8.35 12.75 8.65L5.9 13.3C5.4 13.6 4.75 13.25 4.75 12.65Z" />
  );
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function Square(props: IconProps) {
  const shape = <rect x="3" y="3" width="10" height="10" rx="2" />;
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function Copy(props: IconProps) {
  const front = <rect x="5.5" y="5.5" width="8" height="8" rx="1.6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={front}
      strokeShape={front}
      detail={
        <path d="M3.5 10.5H3.4C2.63 10.5 2 9.87 2 9.1V3.6C2 2.72 2.72 2 3.6 2H9.1C9.87 2 10.5 2.63 10.5 3.4V3.5" />
      }
    />
  );
}

export function Pencil(props: IconProps) {
  const body = <path d="M10.75 2.55L13.45 5.25L5.6 13.1L2.25 13.75L2.9 10.4L10.75 2.55Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={body}
      strokeShape={body}
      cutout={<path d="M9.35 3.95L12.05 6.65" />}
    />
  );
}

export function SquarePen(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <rect
          x="2.25"
          y="2.75"
          width="11"
          height="11"
          rx="1.75"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <path d="M8.25 2.75H4C3.03 2.75 2.25 3.53 2.25 4.5V12C2.25 12.97 3.03 13.75 4 13.75H11.5C12.47 13.75 13.25 12.97 13.25 12V7.75" />
      <path d="M11.65 2.35A1.2 1.2 0 0 1 13.35 4.05L8.25 9.15L6 9.75L6.6 7.5L11.65 2.35Z" />
    </IconSvg>
  );
}

export function Trash2(props: IconProps) {
  const bin = (
    <path d="M3.75 4.25L4.4 12.4C4.47 13.16 5.1 13.75 5.86 13.75H10.14C10.9 13.75 11.53 13.16 11.6 12.4L12.25 4.25Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={bin}
      strokeShape={bin}
      cutout={
        <>
          <path d="M6.6 7.25V10.75" />
          <path d="M9.4 7.25V10.75" />
        </>
      }
      detail={
        <>
          <path d="M2.5 4.25H13.5" />
          <path d="M6 4.25V3C6 2.45 6.45 2 7 2H9C9.55 2 10 2.45 10 3V4.25" />
        </>
      }
    />
  );
}

export function Upload(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.5 10.25V12C2.5 12.83 3.17 13.5 4 13.5H12C12.83 13.5 13.5 12.83 13.5 12V10.25" />
      <path d="M8 10V2.75" />
      <path d="M4.75 5.75L8 2.5L11.25 5.75" />
    </IconSvg>
  );
}

export function Archive(props: IconProps) {
  const body = (
    <path d="M3.25 5.5H12.75V12C12.75 12.83 12.08 13.5 11.25 13.5H4.75C3.92 13.5 3.25 12.83 3.25 12V5.5Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={body}
      strokeShape={body}
      cutout={<path d="M6.5 8.75H9.5" />}
      detail={<rect x="2" y="2.5" width="12" height="3" rx="0.9" />}
    />
  );
}

export function ArchiveRestore(props: IconProps) {
  const body = (
    <path d="M3 5.25H13V12C13 12.83 12.33 13.5 11.5 13.5H4.5C3.67 13.5 3 12.83 3 12V5.25Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={body}
      strokeShape={body}
      cutout={
        <>
          <path d="M8 11.25V7.5" />
          <path d="M6 9.25L8 7.25L10 9.25" />
        </>
      }
      detail={<path d="M3 5.25L4.25 2.75H11.75L13 5.25" />}
    />
  );
}
