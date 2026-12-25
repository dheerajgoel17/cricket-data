import { useState, useSyncExternalStore } from "react";
import { ScrollView, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { DEFAULT_EVENTS, EVENT_IDS, MATCH_EVENTS } from "@cricket/engine/match-events.js";
import { notifications, readFollowed, setFollowed, subscribeFollowed, type Followed } from "@/lib/push";
import { usePush } from "@/lib/use-push";
import { ListRow } from "@/ui/list";
import { RoundButton } from "@/ui/round-button";
import { PickerSheet } from "@/ui/sheet";
import { toast } from "@/ui/toast";
import { Toggle } from "@/ui/toggle";
import { color, icon } from "@/ui/tokens";

/** Whether this phone can be told about a match at all (the header keeps room for one button or two). */
export const canFollow = () => !!notifications();

/**
 * The bell on a match page: a sheet to pick what this match alerts on, all of it or event by event; saving with nothing picked stops the alerts.
 * The first save asks for permission if notifications are off.
 */
export function MatchBell({ match }: { match: Pick<Followed, "id" | "start"> }) {
  const list = useSyncExternalStore(subscribeFollowed, readFollowed, readFollowed);
  const { settings, turnOn, sync } = usePush();
  const { height } = useWindowDimensions();
  const [picked, setPicked] = useState<string[] | null>(null); // the sheet's draft; null while closed
  const mine = settings.on ? list.find((f) => f.id === match.id) : undefined;

  const open = () => {
    void Haptics.selectionAsync();
    // a match followed before the choice existed was told its start and result
    setPicked(mine ? (mine.kinds ?? ["start", "result"]) : DEFAULT_EVENTS);
  };
  const save = async () => {
    const kinds = EVENT_IDS.filter((k) => picked?.includes(k));
    setPicked(null);
    if (!kinds.length) {
      if (!mine) return;
      setFollowed(match, false);
      toast("No more alerts for this match");
      void sync();
      return;
    }
    if (!settings.on) {
      const r = await turnOn();
      if (r !== "on") { toast(r === "denied" ? "Allow notifications in the phone's settings first" : "Notifications are not available in this build"); return; }
    }
    setFollowed({ id: match.id, start: match.start, kinds, at: Date.now() }, true);
    const ok = await sync();
    toast(ok ? "Match alerts saved" : "Saved on this phone. It will reach the server when you are online.");
  };
  const set = (id: string, on: boolean) => setPicked((cur) => (on ? [...(cur ?? []), id] : (cur ?? []).filter((k) => k !== id)));
  const all = EVENT_IDS.every((k) => picked?.includes(k));

  return (
    <>
      <RoundButton label="Match alerts" onPress={open}>
        <Ionicons name={mine ? "notifications" : "notifications-outline"} size={icon.md} color={mine ? color.primary : color.foreground} />
      </RoundButton>
      <PickerSheet visible={!!picked} onClose={() => setPicked(null)} title="Match alerts" action="Save" onAction={() => { void save(); }}>
        <ScrollView style={{ maxHeight: height * 0.68 }}>
          <ListRow flat first title="All events" right={<Toggle label="All events" value={all} onChange={(v) => setPicked(v ? EVENT_IDS : [])} />} />
          {MATCH_EVENTS.map((e) => (
            <ListRow flat key={e.id} title={e.label} right={<Toggle label={e.label} value={!!picked?.includes(e.id)} onChange={(v) => set(e.id, v)} />} />
          ))}
        </ScrollView>
      </PickerSheet>
    </>
  );
}
