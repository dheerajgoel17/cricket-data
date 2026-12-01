import Svg, { Circle, G, Path, Rect } from "react-native-svg";

/** Batting / bowling marks (24 grid, drawn in `color`). Twin of the site's `cricket-icons.tsx`. Decorative unless given a `label`, which makes it one image for screen readers. */
type IconProps = { size?: number; color: string; label?: string };
const a11y = (label?: string) => (label ? ({ accessible: true, accessibilityRole: "image", accessibilityLabel: label } as const) : ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const));

export function BatIcon({ size = 16, color, label }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y(label)}>
      <G transform="rotate(45 12 12)">
        <Rect x={8.5} y={8} width={7} height={15} rx={2} fill={color} />
        <Rect x={11} y={0.5} width={2} height={8} rx={1} fill={color} />
      </G>
    </Svg>
  );
}

export function BallIcon({ size = 16, color, label }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...a11y(label)}>
      <Circle cx={12} cy={12} r={9.5} stroke={color} strokeWidth={2} />
      <Path d="M6.5 5.5c3 3.5 3 9.5 0 13M17.5 5.5c-3 3.5-3 9.5 0 13" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
