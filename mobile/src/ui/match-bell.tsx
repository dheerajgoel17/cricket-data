import { useSyncExternalStore } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { notifications, readFollowed, setFollowed, subscribeFollowed, type Followed } from "@/lib/push";
import { usePush } from "@/lib/use-push";
import { RoundButton } from "@/ui/round-button";
import { toast } from "@/ui/toast";
import { color, icon } from "@/ui/tokens";

/** Whether this phone can be told about a match at all (the header keeps room for one button or two). */
export const canFollow = () => !!notifications();

/** The bell on a match page: follow this match, to be told when it starts and how it ends. Turning the first one on asks for permission if notifications are off. */
export function MatchBell({ match }: { match: Followed }) {
  const list = useSyncExternalStore(subscribeFollowed, readFollowed, readFollowed);
  const { settings, change, turnOn, sync } = usePush();
  const on = settings.on && list.some((f) => f.id === match.id);
  const press = async () => {
    void Haptics.selectionAsync();
    if (on) { setFollowed(match, false); toast("No more alerts for this match"); void sync(); return; }
    if (!settings.on) {
      const r = await turnOn();
      if (r !== "on") { toast(r === "denied" ? "Allow notifications in the phone's settings first" : "Notifications are not available in this build"); return; }
    }
    setFollowed(match, true);
    const ok = await (settings.prefs.match_start === false || settings.prefs.results === false ? change({ prefs: { ...settings.prefs, match_start: true, results: true } }) : sync());
    toast(ok ? "You will be told when it starts and how it ends" : "Saved on this phone. It will reach the server when you are online.");
  };
  return (
    <RoundButton label={on ? "Stop alerts for this match" : "Get alerts for this match"} onPress={() => { void press(); }}>
      <Ionicons name={on ? "notifications" : "notifications-outline"} size={icon.md} color={on ? color.primary : color.foreground} />
    </RoundButton>
  );
}
