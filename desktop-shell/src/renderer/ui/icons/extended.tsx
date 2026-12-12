import { DepthIcon, type IconProps, IconSvg, resolveTone } from "./base";

const BUBBLE_PATH =
  "M8 2.25C4.69 2.25 2 4.66 2 7.65C2 9.02 2.57 10.27 3.5 11.22L2.65 13.75L5.45 12.68C6.24 12.92 7.1 13.05 8 13.05C11.31 13.05 14 10.64 14 7.65C14 4.66 11.31 2.25 8 2.25Z";

export function ChatCircle(props: IconProps) {
  const shape = <path d={BUBBLE_PATH} />;
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function MessageCircleQuestion(props: IconProps) {
  const shape = <path d={BUBBLE_PATH} />;
  return (
    <DepthIcon
      props={props}
      fillShape={shape}
      strokeShape={shape}
      cutout={
        <>
          <path d="M6.6 6.25A1.5 1.5 0 1 1 8.65 7.65C8.2 7.88 8 8.15 8 8.6" />
          <path d="M8 10.45H8.01" strokeWidth={1.85} />
        </>
      }
    />
  );
}

export function MessageSquarePlus(props: IconProps) {
  const shape = <path d={BUBBLE_PATH} />;
  return (
    <DepthIcon
      props={props}
      fillShape={shape}
      strokeShape={shape}
      cutout={
        <>
          <path d="M5.5 6.6H10.5" />
          <path d="M5.5 9.1H8.75" />
        </>
      }
    />
  );
}

export function Send(props: IconProps) {
  const plane = <path d="M13.65 2.35L2.35 6.85L7.1 8.9L9.15 13.65L13.65 2.35Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={plane}
      strokeShape={plane}
      cutout={<path d="M13.3 2.7L7.1 8.9" />}
    />
  );
}

export function Inbox(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M2 9.25H5.25L6.5 10.75H9.5L10.75 9.25H14V11.25C14 12.35 13.1 13.25 12 13.25H4C2.9 13.25 2 12.35 2 11.25V9.25Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M2 9.25H5.25L6.5 10.75H9.5L10.75 9.25H14" />
    </IconSvg>
  );
}

export function At(props: IconProps) {
  return (
    <IconSvg {...props}>
      <circle cx="8" cy="8" r="2.35" />
      <path d="M10.35 8V8.85C10.35 9.85 11.08 10.6 12 10.6C13.05 10.6 13.75 9.65 13.75 8C13.75 4.82 11.18 2.25 8 2.25C4.82 2.25 2.25 4.82 2.25 8C2.25 11.18 4.82 13.75 8 13.75C9.45 13.75 10.75 13.22 11.75 12.35" />
    </IconSvg>
  );
}

export function Paperclip(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M11.65 6.85L6.7 11.8C5.68 12.82 4.02 12.82 3 11.8C1.98 10.78 1.98 9.12 3 8.1L8.45 2.65C9.13 1.97 10.24 1.97 10.92 2.65C11.6 3.33 11.6 4.44 10.92 5.12L5.65 10.38C5.3 10.73 4.74 10.73 4.4 10.38C4.05 10.03 4.05 9.47 4.4 9.12L8.9 4.62" />
    </IconSvg>
  );
}

export function Link2(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M8.8 4.55L9.95 3.4C10.83 2.52 12.27 2.52 13.15 3.4C14.03 4.28 14.03 5.72 13.15 6.6L11.45 8.3C10.57 9.18 9.13 9.18 8.25 8.3" />
      <path d="M7.2 11.45L6.05 12.6C5.17 13.48 3.73 13.48 2.85 12.6C1.97 11.72 1.97 10.28 2.85 9.4L4.55 7.7C5.43 6.82 6.87 6.82 7.75 7.7" />
    </IconSvg>
  );
}

export function Bell(props: IconProps) {
  const dome = <path d="M4.25 6.25A3.75 3.75 0 0 1 11.75 6.25C11.75 9.3 13 10.65 13.5 11.25H2.5C3 10.65 4.25 9.3 4.25 6.25Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={dome}
      strokeShape={dome}
      detail={<path d="M6.4 13.4A1.75 1.75 0 0 0 9.6 13.4" />}
    />
  );
}

export function BellSlash(props: IconProps) {
  const dome = <path d="M4.25 6.25A3.75 3.75 0 0 1 11.75 6.25C11.75 9.3 13 10.65 13.5 11.25H2.5C3 10.65 4.25 9.3 4.25 6.25Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={dome}
      strokeShape={
        <>
          <path d="M6.25 2.95A3.75 3.75 0 0 1 11.75 6.25C11.75 7.5 12 8.5 12.3 9.25" />
          <path d="M4.25 6.25C4.25 9.3 3 10.65 2.5 11.25H11.25" />
        </>
      }
      detail={
        <>
          <path d="M6.4 13.4A1.75 1.75 0 0 0 9.6 13.4" />
          <path d="M2.25 2.25L13.75 13.75" />
        </>
      }
    />
  );
}

export function ShieldQuestion(props: IconProps) {
  const shield = (
    <path d="M8 1.85L13.25 3.9V7.55C13.25 10.9 10.95 13.15 8 14.15C5.05 13.15 2.75 10.9 2.75 7.55V3.9L8 1.85Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={shield}
      strokeShape={shield}
      cutout={
        <>
          <path d="M8 5.25V8.35" />
          <path d="M8 10.75H8.01" strokeWidth={1.9} />
        </>
      }
    />
  );
}

export function Lock(props: IconProps) {
  const body = <rect x="3" y="7" width="10" height="6.75" rx="1.8" />;
  return (
    <DepthIcon
      props={props}
      fillShape={body}
      strokeShape={body}
      cutout={<path d="M8 10.35H8.01" strokeWidth={2.1} />}
      detail={<path d="M5.25 7V5C5.25 3.48 6.48 2.25 8 2.25C9.52 2.25 10.75 3.48 10.75 5V7" />}
    />
  );
}

export function Unplug(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.5 13.5L4.7 11.3" />
      <path d="M13.5 2.5L11.3 4.7" />
      <path d="M3.25 9.75L6.25 12.75L7.65 11.35C8.2 10.8 8.2 9.9 7.65 9.35L6.65 8.35C6.1 7.8 5.2 7.8 4.65 8.35L3.25 9.75Z" />
      <path d="M6.65 8.35L7.9 7.1" />
      <path d="M8.9 10.6L10.15 9.35" />
      <path d="M9.75 3.25L12.75 6.25L11.35 7.65C10.8 8.2 9.9 8.2 9.35 7.65L8.35 6.65C7.8 6.1 7.8 5.2 8.35 4.65L9.75 3.25Z" />
    </IconSvg>
  );
}

export function Eye(props: IconProps) {
  const almond = (
    <path d="M1.75 8C3 5.1 5.3 3.75 8 3.75C10.7 3.75 13 5.1 14.25 8C13 10.9 10.7 12.25 8 12.25C5.3 12.25 3 10.9 1.75 8Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={almond}
      strokeShape={almond}
      cutout={<circle cx="8" cy="8" r="2" />}
    />
  );
}

export function User(props: IconProps) {
  const head = <circle cx="8" cy="5.1" r="2.6" />;
  const body = <path d="M2.75 13.5C3.2 11.2 5.35 9.75 8 9.75C10.65 9.75 12.8 11.2 13.25 13.5Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={
        <>
          {head}
          {body}
        </>
      }
      strokeShape={
        <>
          {head}
          <path d="M2.75 13.5C3.2 11.2 5.35 9.75 8 9.75C10.65 9.75 12.8 11.2 13.25 13.5" />
        </>
      }
    />
  );
}

export function Users(props: IconProps) {
  const leadHead = <circle cx="6.25" cy="5.35" r="2.35" />;
  const secondHead = <circle cx="11.1" cy="5.85" r="1.8" />;
  const leadBody = <path d="M1.75 13.25C2.2 11.25 4.05 9.85 6.25 9.85C8.45 9.85 10.3 11.25 10.75 13.25Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={
        <>
          {leadHead}
          {secondHead}
          {leadBody}
        </>
      }
      strokeShape={
        <>
          {leadHead}
          {secondHead}
          <path d="M1.75 13.25C2.2 11.25 4.05 9.85 6.25 9.85C8.45 9.85 10.3 11.25 10.75 13.25" />
          <path d="M11.35 9.9C12.85 10.1 13.95 11.35 14.25 13.1" />
        </>
      }
    />
  );
}

export function Handshake(props: IconProps) {
  const clasp = (
    <path d="M2 7.5L4.75 4.75C5.35 4.15 6.3 4.1 6.95 4.65L8 5.55L9.05 4.65C9.7 4.1 10.65 4.15 11.25 4.75L14 7.5L9.35 11.75C8.55 12.45 7.45 12.45 6.65 11.75L2 7.5Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={clasp}
      strokeShape={clasp}
      cutout={<path d="M9.05 4.65L6.75 6.75C6.25 7.2 6.25 7.95 6.75 8.4C7.2 8.85 7.95 8.85 8.4 8.4L10 6.85" />}
    />
  );
}

export function Settings(props: IconProps) {
  const gear = (
    <path d="M6.9 2.2C7.05 1.8 7.5 1.75 8 1.75C8.5 1.75 8.95 1.8 9.1 2.2L9.55 3.35C10.05 3.5 10.5 3.76 10.9 4.1L12.1 3.9C12.5 3.85 12.95 4.15 13.2 4.6C13.45 5.05 13.65 5.5 13.4 5.85L12.65 6.8C12.75 7.2 12.8 7.6 12.8 8C12.8 8.4 12.75 8.8 12.65 9.2L13.4 10.15C13.65 10.5 13.45 10.95 13.2 11.4C12.95 11.85 12.5 12.15 12.1 12.1L10.9 11.9C10.5 12.24 10.05 12.5 9.55 12.65L9.1 13.8C8.95 14.2 8.5 14.25 8 14.25C7.5 14.25 7.05 14.2 6.9 13.8L6.45 12.65C5.95 12.5 5.5 12.24 5.1 11.9L3.9 12.1C3.5 12.15 3.05 11.85 2.8 11.4C2.55 10.95 2.35 10.5 2.6 10.15L3.35 9.2C3.25 8.8 3.2 8.4 3.2 8C3.2 7.6 3.25 7.2 3.35 6.8L2.6 5.85C2.35 5.5 2.55 5.05 2.8 4.6C3.05 4.15 3.5 3.85 3.9 3.9L5.1 4.1C5.5 3.76 5.95 3.5 6.45 3.35L6.9 2.2Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={gear}
      strokeShape={gear}
      cutout={<circle cx="8" cy="8" r="2.1" />}
    />
  );
}

export function Wrench(props: IconProps) {
  const shape = (
    <path d="M13.55 6.1A3.6 3.6 0 0 1 8.85 9.15L4.8 13.2A1.45 1.45 0 1 1 2.75 11.15L6.8 7.1A3.6 3.6 0 0 1 9.9 2.45L9.2 4.85L11.15 6.8L13.55 6.1Z" />
  );
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function Palette(props: IconProps) {
  const body = (
    <path d="M8 2.25C4.82 2.25 2.25 4.82 2.25 8C2.25 11.18 4.82 13.75 8 13.75C8.9 13.75 9.5 13.1 9.5 12.3C9.5 11.9 9.35 11.55 9.1 11.25C8.85 10.95 8.7 10.65 8.7 10.25C8.7 9.55 9.25 9 9.95 9H11.25C12.65 9 13.75 7.9 13.75 6.5C13.75 4.1 11.15 2.25 8 2.25Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={body}
      strokeShape={body}
      cutout={
        <>
          <path d="M5.25 7.35H5.26" strokeWidth={1.85} />
          <path d="M7.35 5.1H7.36" strokeWidth={1.85} />
          <path d="M10.45 5.9H10.46" strokeWidth={1.85} />
        </>
      }
    />
  );
}

export function ListChecks(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M2.25 4.35L3.65 5.75L6.25 3.15" />
      <path d="M8.25 4.5H13.75" />
      <path d="M2.25 8.5L3.65 9.9L6.25 7.3" />
      <path d="M8.25 8.75H13.75" />
      <path d="M2.5 12.5H5.5" />
      <path d="M8.25 12.5H13.75" />
    </IconSvg>
  );
}

export function ScrollText(props: IconProps) {
  const sheet = (
    <path d="M4.25 2.25H11.5C12.6 2.25 13.5 3.15 13.5 4.25V5.25H11.75V11.75C11.75 12.85 10.85 13.75 9.75 13.75H4.25C3.15 13.75 2.25 12.85 2.25 11.75V10.75H4.25V2.25Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={sheet}
      strokeShape={sheet}
      cutout={
        <>
          <path d="M6.25 5.75H9.75" />
          <path d="M6.25 8.5H9.75" />
        </>
      }
    />
  );
}

export function Flag(props: IconProps) {
  const pennant = (
    <path d="M3.5 3.25C5.5 2.25 7.5 4.25 9.5 3.25C10.8 2.6 11.8 2.85 12.75 3.25V9.25C11.8 8.85 10.8 8.6 9.5 9.25C7.5 10.25 5.5 8.25 3.5 9.25V3.25Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={pennant}
      strokeShape={pennant}
      detail={<path d="M3.5 2.25V13.75" />}
    />
  );
}

export function Flame(props: IconProps) {
  const shape = (
    <path d="M8.25 2C8.25 2 12.5 5 12.5 9.25C12.5 11.87 10.49 14 8 14C5.51 14 3.5 11.87 3.5 9.25C3.5 7.55 4.45 6.1 5.25 5.25C5.25 6.55 6.1 7.25 6.85 7.25C6.5 5.25 7.25 3.25 8.25 2Z" />
  );
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function Trophy(props: IconProps) {
  const cup = <path d="M4.75 2.5H11.25V6.75C11.25 8.55 9.8 10 8 10C6.2 10 4.75 8.55 4.75 6.75V2.5Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={cup}
      strokeShape={cup}
      detail={
        <>
          <path d="M4.75 3.75H3C2.72 3.75 2.5 3.97 2.5 4.25V5.25C2.5 6.5 3.5 7.5 4.75 7.5" />
          <path d="M11.25 3.75H13C13.28 3.75 13.5 3.97 13.5 4.25V5.25C13.5 6.5 12.5 7.5 11.25 7.5" />
          <path d="M8 10V13.5" />
          <path d="M5.25 13.5H10.75" />
        </>
      }
    />
  );
}

export function Brain(props: IconProps) {
  const lobes = (
    <>
      <path d="M8 3.5C8 2.67 7.33 2 6.5 2C5.67 2 5 2.62 4.92 3.42C3.78 3.62 2.9 4.62 2.9 5.82C2.9 6.38 3.1 6.9 3.42 7.3C2.7 7.82 2.25 8.66 2.25 9.6C2.25 10.95 3.22 12.08 4.5 12.32C4.7 13.28 5.55 14 6.55 14C7.35 14 8 13.35 8 12.55V3.5Z" />
      <path d="M8 3.5C8 2.67 8.67 2 9.5 2C10.33 2 11 2.62 11.08 3.42C12.22 3.62 13.1 4.62 13.1 5.82C13.1 6.38 12.9 6.9 12.58 7.3C13.3 7.82 13.75 8.66 13.75 9.6C13.75 10.95 12.78 12.08 11.5 12.32C11.3 13.28 10.45 14 9.45 14C8.65 14 8 13.35 8 12.55V3.5Z" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={lobes}
      strokeShape={lobes}
      cutout={
        <>
          <path d="M5.4 6.75C6.05 7.2 6.05 8.1 5.4 8.55" />
          <path d="M10.6 6.75C9.95 7.2 9.95 8.1 10.6 8.55" />
        </>
      }
    />
  );
}

export function BarChart3(props: IconProps) {
  const bars = (
    <>
      <rect x="2.75" y="8.25" width="2.5" height="5.25" rx="0.7" />
      <rect x="6.75" y="2.75" width="2.5" height="10.75" rx="0.7" />
      <rect x="10.75" y="5.5" width="2.5" height="8" rx="0.7" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={bars}
      strokeShape={bars}
      detail={<path d="M1.75 13.5H14.25" />}
    />
  );
}

export function Gauge(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M3.15 12.25A5.75 5.75 0 1 1 12.85 12.25Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <path d="M3.15 12.25A5.75 5.75 0 1 1 12.85 12.25" />
      <circle cx="8" cy="10.25" r="1.2" />
      <path d="M8.85 9.4L11.25 6.75" />
    </IconSvg>
  );
}

export function Coins(props: IconProps) {
  const front = <circle cx="6.25" cy="9.5" r="3.75" />;
  return (
    <DepthIcon
      props={props}
      fillShape={front}
      strokeShape={front}
      detail={<path d="M6.75 5.75A3.75 3.75 0 1 1 10.25 9.25" />}
    />
  );
}

export function Clock(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={<path d="M8 4.75V8L10.35 9.5" />}
    />
  );
}

export function Calendar(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      {tone !== "outline" && (
        <path
          d="M4 3.25H12C13.1 3.25 14 4.15 14 5.25V6.5H2V5.25C2 4.15 2.9 3.25 4 3.25Z"
          fill="currentColor"
          fillOpacity={tone === "solid" ? 0.95 : 0.16}
          stroke="none"
        />
      )}
      <rect x="2" y="3.25" width="12" height="10.5" rx="2" />
      <path d="M2 6.5H14" />
      <path d="M5.25 1.75V4" />
      <path d="M10.75 1.75V4" />
    </IconSvg>
  );
}

export function Hourglass(props: IconProps) {
  const bulbs = (
    <>
      <path d="M4.75 2H11.25V4.3C11.25 5.6 10.45 6.75 9.25 7.4L8 8L6.75 7.4C5.55 6.75 4.75 5.6 4.75 4.3V2Z" />
      <path d="M4.75 14H11.25V11.7C11.25 10.4 10.45 9.25 9.25 8.6L8 8L6.75 8.6C5.55 9.25 4.75 10.4 4.75 11.7V14Z" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={bulbs}
      strokeShape={bulbs}
      detail={
        <>
          <path d="M3.75 2H12.25" />
          <path d="M3.75 14H12.25" />
        </>
      }
    />
  );
}

export function Monitor(props: IconProps) {
  const screen = <rect x="2" y="2.5" width="12" height="8.5" rx="1.75" />;
  return (
    <DepthIcon
      props={props}
      fillShape={screen}
      strokeShape={screen}
      detail={
        <>
          <path d="M8 11V13.5" />
          <path d="M5.25 13.5H10.75" />
        </>
      }
    />
  );
}

export function MonitorPlay(props: IconProps) {
  const screen = <rect x="2" y="2.5" width="12" height="8.5" rx="1.75" />;
  return (
    <DepthIcon
      props={props}
      fillShape={screen}
      strokeShape={screen}
      cutout={<path d="M7 5.1L10.1 6.75L7 8.4Z" />}
      detail={
        <>
          <path d="M8 11V13.5" />
          <path d="M5.25 13.5H10.75" />
        </>
      }
    />
  );
}

export function Laptop(props: IconProps) {
  const screen = <rect x="2.75" y="3" width="10.5" height="7.5" rx="1.4" />;
  return (
    <DepthIcon
      props={props}
      fillShape={screen}
      strokeShape={screen}
      detail={<path d="M1.75 12.75H14.25" />}
    />
  );
}

export function Smartphone(props: IconProps) {
  const frame = <rect x="4.25" y="1.75" width="7.5" height="12.5" rx="1.8" />;
  return (
    <DepthIcon
      props={props}
      fillShape={frame}
      strokeShape={frame}
      cutout={<path d="M7 11.75H9" />}
    />
  );
}

export function Globe(props: IconProps) {
  const ring = <circle cx="8" cy="8" r="6" />;
  return (
    <DepthIcon
      props={props}
      fillShape={ring}
      strokeShape={ring}
      cutout={
        <>
          <ellipse cx="8" cy="8" rx="2.75" ry="6" />
          <path d="M2.25 8H13.75" />
        </>
      }
    />
  );
}

export function Sun(props: IconProps) {
  const core = <circle cx="8" cy="8" r="2.75" />;
  return (
    <DepthIcon
      props={props}
      fillShape={core}
      strokeShape={core}
      detail={
        <>
          <path d="M8 1.75V3.1" />
          <path d="M8 12.9V14.25" />
          <path d="M1.75 8H3.1" />
          <path d="M12.9 8H14.25" />
          <path d="M3.58 3.58L4.54 4.54" />
          <path d="M11.46 11.46L12.42 12.42" />
          <path d="M12.42 3.58L11.46 4.54" />
          <path d="M4.54 11.46L3.58 12.42" />
        </>
      }
    />
  );
}

export function Moon(props: IconProps) {
  const crescent = <path d="M12.85 9.65A5.25 5.25 0 0 1 6.35 3.15A5.5 5.5 0 1 0 12.85 9.65Z" />;
  return <DepthIcon props={props} fillShape={crescent} strokeShape={crescent} />;
}

export function ImageIcon(props: IconProps) {
  const frame = <rect x="2" y="2.75" width="12" height="10.5" rx="2" />;
  return (
    <DepthIcon
      props={props}
      fillShape={frame}
      strokeShape={frame}
      cutout={
        <>
          <path d="M2.5 11.5L5.75 8.25L8.25 10.75L10.5 8.5L13.5 11.5" />
          <path d="M5.75 5.75H5.76" strokeWidth={1.85} />
        </>
      }
    />
  );
}

export function FilmStrip(props: IconProps) {
  const frame = <rect x="2" y="2.75" width="12" height="10.5" rx="1.75" />;
  return (
    <DepthIcon
      props={props}
      fillShape={frame}
      strokeShape={frame}
      cutout={
        <>
          <path d="M4.75 2.75V13.25" />
          <path d="M11.25 2.75V13.25" />
          <path d="M2 6.25H4.75" />
          <path d="M2 9.75H4.75" />
          <path d="M11.25 6.25H14" />
          <path d="M11.25 9.75H14" />
          <path d="M4.75 8H11.25" />
        </>
      }
    />
  );
}
