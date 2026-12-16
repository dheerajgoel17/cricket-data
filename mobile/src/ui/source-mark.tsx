import Svg, { Path } from "react-native-svg";
import { color } from "@/ui/tokens";

/** Official-style X mark for tipster rows. */
export function XMark({ size = 12, tint = color.foreground }: { size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="X">
      <Path
        fill={tint}
        d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"
      />
    </Svg>
  );
}

/** Telegram paper-plane mark for tipster rows. */
export function TelegramMark({ size = 12, tint = color.foreground }: { size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Telegram">
      <Path
        fill={tint}
        d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.86.42z"
      />
    </Svg>
  );
}

/** Spreadsheet / sheet tipster mark. */
export function SheetMark({ size = 12, tint = color.foreground }: { size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Sheet">
      <Path
        fill={tint}
        d="M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm1 2v3h6V5H5zm8 0v3h6V5h-6zM5 10v4h6v-4H5zm8 0v4h6v-4h-6zM5 16v3h6v-3H5zm8 0v3h6v-3h-6z"
      />
    </Svg>
  );
}

export function SourceMark({
  source,
  size = 12,
  tint,
}: {
  source: "telegram" | "twitter" | "sheet" | string;
  size?: number;
  tint?: string;
}) {
  if (source === "twitter") return <XMark size={size} tint={tint} />;
  if (source === "sheet") return <SheetMark size={size} tint={tint} />;
  return <TelegramMark size={size} tint={tint} />;
}
