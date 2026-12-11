import { DepthIcon, type IconProps, IconSvg, resolveTone } from "./base";

export function GitBranch(props: IconProps) {
  const nodes = (
    <>
      <circle cx="4.5" cy="3.5" r="1.75" />
      <circle cx="4.5" cy="12.5" r="1.75" />
      <circle cx="11.5" cy="4.75" r="1.75" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={nodes}
      strokeShape={nodes}
      detail={
        <>
          <path d="M4.5 5.25V10.75" />
          <path d="M11.5 6.5V7.5C11.5 9.16 10.16 10.5 8.5 10.5H4.5" />
        </>
      }
    />
  );
}

export function GitCommitHorizontal(props: IconProps) {
  const node = <circle cx="8" cy="8" r="2.5" />;
  return (
    <DepthIcon
      props={props}
      fillShape={node}
      strokeShape={node}
      detail={
        <>
          <path d="M1.75 8H5.5" />
          <path d="M10.5 8H14.25" />
        </>
      }
    />
  );
}

export function FileDiff(props: IconProps) {
  const doc = (
    <path d="M4.25 2H9.25L12.75 5.5V12.5C12.75 13.33 12.08 14 11.25 14H4.25C3.42 14 2.75 13.33 2.75 12.5V3.5C2.75 2.67 3.42 2 4.25 2Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={doc}
      strokeShape={doc}
      cutout={
        <>
          <path d="M8 6V9.25" />
          <path d="M6.35 7.62H9.65" />
          <path d="M6.35 11.35H9.65" />
        </>
      }
    />
  );
}

export function GitMerge(props: IconProps) {
  const nodes = (
    <>
      <circle cx="4.5" cy="3.5" r="1.75" />
      <circle cx="4.5" cy="12.5" r="1.75" />
      <circle cx="11.5" cy="11.5" r="1.75" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={nodes}
      strokeShape={nodes}
      detail={
        <>
          <path d="M4.5 5.25V10.75" />
          <path d="M4.5 5.25C4.5 8.35 6.75 11.5 9.75 11.5" />
        </>
      }
    />
  );
}

export function GitPullRequest(props: IconProps) {
  const nodes = (
    <>
      <circle cx="4.25" cy="3.5" r="1.75" />
      <circle cx="4.25" cy="12.5" r="1.75" />
      <circle cx="11.75" cy="12.5" r="1.75" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={nodes}
      strokeShape={nodes}
      detail={
        <>
          <path d="M4.25 5.25V10.75" />
          <path d="M11.75 10.75V5.5C11.75 4.4 10.85 3.5 9.75 3.5H8" />
          <path d="M9.5 2L7.75 3.5L9.5 5" />
        </>
      }
    />
  );
}

export function GitCompareArrows(props: IconProps) {
  const rings = (
    <>
      <circle cx="6.25" cy="6.25" r="3.75" />
      <circle cx="9.75" cy="9.75" r="3.75" />
    </>
  );
  return <DepthIcon props={props} fillShape={rings} strokeShape={rings} />;
}

export function FileText(props: IconProps) {
  const doc = (
    <path d="M4.25 2H9.25L12.75 5.5V12.5C12.75 13.33 12.08 14 11.25 14H4.25C3.42 14 2.75 13.33 2.75 12.5V3.5C2.75 2.67 3.42 2 4.25 2Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={doc}
      strokeShape={doc}
      cutout={
        <>
          <path d="M9 2.25V5.25C9 5.53 9.22 5.75 9.5 5.75H12.5" />
          <path d="M5.5 8.5H10.25" />
          <path d="M5.5 11H8.75" />
        </>
      }
    />
  );
}

export function Files(props: IconProps) {
  const front = (
    <path d="M6.25 4.25H9.75L12.75 7.25V12.75C12.75 13.44 12.19 14 11.5 14H6.25C5.56 14 5 13.44 5 12.75V5.5C5 4.81 5.56 4.25 6.25 4.25Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={front}
      strokeShape={front}
      detail={<path d="M3.25 11.5V3.25C3.25 2.56 3.81 2 4.5 2H8.75" />}
    />
  );
}

export function FilePen(props: IconProps) {
  const pen = <path d="M10.75 2.5L13.25 5L6 12.25L2.75 13L3.5 9.75L10.75 2.5Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={pen}
      strokeShape={pen}
      detail={<path d="M7.5 13.5H13.5" />}
    />
  );
}

export function Folder(props: IconProps) {
  const shape = (
    <path d="M2 4.5C2 3.67 2.67 3 3.5 3H6.15C6.55 3 6.93 3.18 7.18 3.5L8 4.5H12.5C13.33 4.5 14 5.17 14 6V11.75C14 12.58 13.33 13.25 12.5 13.25H3.5C2.67 13.25 2 12.58 2 11.75V4.5Z" />
  );
  return <DepthIcon props={props} fillShape={shape} strokeShape={shape} />;
}

export function FolderPlus(props: IconProps) {
  const shape = (
    <path d="M2 4.5C2 3.67 2.67 3 3.5 3H6.15C6.55 3 6.93 3.18 7.18 3.5L8 4.5H12.5C13.33 4.5 14 5.17 14 6V11.75C14 12.58 13.33 13.25 12.5 13.25H3.5C2.67 13.25 2 12.58 2 11.75V4.5Z" />
  );
  return (
    <DepthIcon
      props={props}
      fillShape={shape}
      strokeShape={shape}
      cutout={
        <>
          <path d="M8 7.25V10.75" />
          <path d="M6.25 9H9.75" />
        </>
      }
    />
  );
}

export function TerminalIcon(props: IconProps) {
  const tone = resolveTone(props);
  return (
    <IconSvg {...props}>
      <path d="M2.5 4.25L6.75 8L2.5 11.75" />
      <path d="M8 11.75H13.5" strokeOpacity={tone === "hierarchical" ? 0.55 : 1} />
    </IconSvg>
  );
}

export function SquareTerminal(props: IconProps) {
  const frame = <rect x="2" y="2.75" width="12" height="10.5" rx="2.1" />;
  return (
    <DepthIcon
      props={props}
      fillShape={frame}
      strokeShape={frame}
      cutout={
        <>
          <path d="M4.75 6.25L6.85 8L4.75 9.75" />
          <path d="M8.5 9.75H11.25" />
        </>
      }
    />
  );
}

export function Graph(props: IconProps) {
  const nodes = (
    <>
      <circle cx="8" cy="3.5" r="1.65" />
      <circle cx="3.5" cy="9" r="1.65" />
      <circle cx="12.5" cy="7.5" r="1.65" />
      <circle cx="9.25" cy="12.5" r="1.65" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={nodes}
      strokeShape={nodes}
      detail={
        <>
          <path d="M6.9 4.75L4.55 7.65" />
          <path d="M9.3 4.55L11.2 6.3" />
          <path d="M5 9.85L7.75 11.6" />
          <path d="M11.65 8.9L10.1 11.1" />
        </>
      }
    />
  );
}

export function Network(props: IconProps) {
  const nodes = (
    <>
      <rect x="2" y="6.25" width="3.5" height="3.5" rx="0.9" />
      <rect x="10.5" y="2.5" width="3.5" height="3.5" rx="0.9" />
      <rect x="10.5" y="10" width="3.5" height="3.5" rx="0.9" />
    </>
  );
  return (
    <DepthIcon
      props={props}
      fillShape={nodes}
      strokeShape={nodes}
      detail={
        <>
          <path d="M5.5 8H7.75" />
          <path d="M10.5 4.25H8.75C8.2 4.25 7.75 4.7 7.75 5.25V10.75C7.75 11.3 8.2 11.75 8.75 11.75H10.5" />
        </>
      }
    />
  );
}

export function Package(props: IconProps) {
  const cube = <path d="M8 2L13.25 5V11L8 14L2.75 11V5L8 2Z" />;
  return (
    <DepthIcon
      props={props}
      fillShape={cube}
      strokeShape={cube}
      cutout={
        <>
          <path d="M3 5.15L8 8L13 5.15" />
          <path d="M8 8V13.75" />
        </>
      }
    />
  );
}
