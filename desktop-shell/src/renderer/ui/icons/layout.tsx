import { DepthIcon, type IconProps, IconSvg, resolveTone } from "./base";

export function PanelLeft(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M4.1 2.5H6V13.5H4.1C2.94 13.5 2 12.56 2 11.4V4.6C2 3.44 2.94 2.5 4.1 2.5Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <rect x="2" y="2.5" width="12" height="11" rx="2.1" />
      <path d="M6 2.5V13.5" />
    </IconSvg>
  );
}

export function PanelRight(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M10 2.5H11.9C13.06 2.5 14 3.44 14 4.6V11.4C14 12.56 13.06 13.5 11.9 13.5H10V2.5Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <rect x="2" y="2.5" width="12" height="11" rx="2.1" />
      <path d="M10 2.5V13.5" />
    </IconSvg>
  );
}

export function PanesIcon(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M4.1 2.5H8V13.5H4.1C2.94 13.5 2 12.56 2 11.4V4.6C2 3.44 2.94 2.5 4.1 2.5Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <rect x="2" y="2.5" width="12" height="11" rx="2.1" />
      <path d="M8 2.5V13.5" />
    </IconSvg>
  );
}

export function Columns2(props: IconProps) {
  const shape = (
    <>
      <rect x="2" y="2.5" width="4.75" height="11" rx="1.4" />
      <rect x="9.25" y="2.5" width="4.75" height="11" rx="1.4" />
    </>
  );
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function ColumnsPlusRight(props: IconProps) {
  const col = <rect x="2" y="2.75" width="6.25" height="10.5" rx="1.5" />;
  return (
    <DepthIcon
      props={props}
      fillShape={col}
      strokeShape={col}
      detail={
        <>
          <path d="M12.25 6V10" />
          <path d="M10.25 8H14.25" />
        </>
      }
    />
  );
}

export function Rows2(props: IconProps) {
  const shape = (
    <>
      <rect x="2.5" y="2" width="11" height="4.75" rx="1.4" />
      <rect x="2.5" y="9.25" width="11" height="4.75" rx="1.4" />
    </>
  );
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function RowsPlusBottom(props: IconProps) {
  const row = <rect x="2.75" y="2" width="10.5" height="6.25" rx="1.5" />;
  return (
    <DepthIcon
      props={props}
      fillShape={row}
      strokeShape={row}
      detail={
        <>
          <path d="M8 10.25V14.25" />
          <path d="M6 12.25H10" />
        </>
      }
    />
  );
}

export function CornersIn(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M5.5 2.5V5.5H2.5" />
      <path d="M10.5 2.5V5.5H13.5" />
      <path d="M5.5 13.5V10.5H2.5" />
      <path d="M10.5 13.5V10.5H13.5" />
    </IconSvg>
  );
}

export function CornersOut(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.5 5.5V3.5C2.5 2.95 2.95 2.5 3.5 2.5H5.5" />
      <path d="M10.5 2.5H12.5C13.05 2.5 13.5 2.95 13.5 3.5V5.5" />
      <path d="M13.5 10.5V12.5C13.5 13.05 13.05 13.5 12.5 13.5H10.5" />
      <path d="M5.5 13.5H3.5C2.95 13.5 2.5 13.05 2.5 12.5V10.5" />
    </IconSvg>
  );
}

export function FrameCorners(props: IconProps) {
  const frame = <rect x="2" y="2.75" width="12" height="10.5" rx="2" />;
  return (
    <DepthIcon
      props={props}
      fillShape={frame}
      strokeShape={frame}
      cutout={
        <>
          <path d="M4.75 7.5V5.5H6.75" />
          <path d="M11.25 8.5V10.5H9.25" />
        </>
      }
    />
  );
}

export function Maximize2(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M9.5 2.75H13.25V6.5" />
      <path d="M13 3L9.25 6.75" />
      <path d="M6.5 13.25H2.75V9.5" />
      <path d="M3 13L6.75 9.25" />
    </IconSvg>
  );
}

export function Minimize2(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M9.5 3V6.5H13" />
      <path d="M13.25 2.75L9.75 6.25" />
      <path d="M6.5 13V9.5H3" />
      <path d="M2.75 13.25L6.25 9.75" />
    </IconSvg>
  );
}

export function Table2(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M3.8 2.75H12.2C13.19 2.75 14 3.56 14 4.55V6.25H2V4.55C2 3.56 2.81 2.75 3.8 2.75Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <rect x="2" y="2.75" width="12" height="10.5" rx="1.8" />
      <path d="M2 6.25H14" />
      <path d="M2 9.75H14" />
      <path d="M6.5 6.25V13.25" />
    </IconSvg>
  );
}

export function WrapText(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.5 3.5H13.5" />
      <path d="M2.5 7.75H11.25C12.49 7.75 13.5 8.76 13.5 10C13.5 11.24 12.49 12.25 11.25 12.25H8.5" />
      <path d="M9.75 10.75L8.25 12.25L9.75 13.75" />
      <path d="M2.5 12.25H5.75" />
    </IconSvg>
  );
}
