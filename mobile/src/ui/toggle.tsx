import { Switch } from "react-native";
import { color } from "@/ui/tokens";

/** The platform switch in the app's colours, for a `ListRow`'s right slot. */
export function Toggle({ label, value, disabled, onChange }: { label: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ false: color.secondary, true: color.primary }} thumbColor={color.foreground} />;
}
