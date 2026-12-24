import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, ScrollView, StyleSheet, Switch } from "react-native";
import { PUSH_CATEGORIES } from "@cricket/engine/push.js";
import { useAuth } from "@/lib/auth";
import { notifications, permission, type Permission } from "@/lib/push";
import { clock } from "@/lib/push-core";
import { usePush } from "@/lib/use-push";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { ListRow, Section } from "@/ui/list";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { PageHeader } from "@/ui/page-header";
import { PickerSheet } from "@/ui/sheet";
import { Text } from "@/ui/text";
import { toast } from "@/ui/toast";
import { color, space, type } from "@/ui/tokens";
import { Wheel } from "@/ui/wheel";

const TIMES = Array.from({ length: 48 }, (_, i) => clock(i * 30));
const OFFLINE = "Saved on this phone. It will reach the server when you are online.";

function Toggle({ label, value, disabled, onChange }: { label: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ false: color.secondary, true: color.primary }} thumbColor={color.foreground} />;
}

/** Notification settings: the master switch, one switch per category and quiet hours. What the phone's own settings block is said plainly, with the way there. */
export default function NotificationSettings() {
  const inset = useScreenInsets(false);
  const { user, openSignIn } = useAuth();
  const { settings, registered, change, turnOn } = usePush();
  const [perm, setPerm] = useState<Permission | null>(null);
  const [picking, setPicking] = useState<"from" | "to" | null>(null);
  const [pick, setPick] = useState(0);
  const supported = !!notifications();

  const check = useCallback(() => { void permission().then(setPerm); }, []);
  useEffect(() => {
    check(); // and again on the way back from the phone's settings
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    return () => sub.remove();
  }, [check]);

  const apply = (next: Parameters<typeof change>[0]) => { void change(next).then((ok) => { if (!ok) toast(OFFLINE); }); };
  const master = async (on: boolean) => {
    if (!on) return apply({ on: false });
    const r = await turnOn();
    if (r === "unavailable") toast("Notifications are not available in this build");
    check();
  };

  const blocked = perm === "denied" || (settings.on && perm === "ask");
  const active = settings.on && !blocked;
  const time = (which: "from" | "to") => () => { setPick(Math.round(settings.quiet[which] / 30) % TIMES.length); setPicking(which); };

  return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>
      <PageHeader title="Notifications" />
      {!supported ? (
        <EmptyState title="Not available on this phone yet" body="Notifications work in the Android app." />
      ) : (
        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: inset.bottom + space.stack }]}>
          {blocked ? (
            <EmptyState compact title={perm === "denied" ? "Blocked in phone settings" : "Permission needed"}
              body={perm === "denied" ? "Nothing can be shown until notifications are allowed for Fancy.cash." : "Allow notifications to start receiving them."}
              action={<Button size="sm" label={perm === "denied" ? "Open phone settings" : "Allow"} onPress={() => { if (perm === "denied") void Linking.openSettings(); else void master(true); }} />} />
          ) : null}
          <Section title="All">
            <ListRow first title="Notifications" sub={!settings.on ? "Off. Nothing is sent" : blocked ? "On here, blocked by the phone" : registered ? "On" : "On. Waiting for a connection"}
              right={<Toggle label="Notifications" value={settings.on} onChange={(v) => { void master(v); }} />} />
          </Section>
          <Section title="Tell me about">
            {PUSH_CATEGORIES.map((c, i) => (
              <ListRow key={c.id} first={!i} title={c.label} sub={c.hint}
                right={<Toggle label={c.label} disabled={!active} value={active && settings.prefs[c.id] !== false} onChange={(v) => apply({ prefs: { ...settings.prefs, [c.id]: v } })} />} />
            ))}
          </Section>
          <Section title="Quiet hours">
            <ListRow first title="Quiet hours" sub="Held back until they end"
              right={<Toggle label="Quiet hours" disabled={!active} value={active && settings.quiet.on} onChange={(v) => apply({ quiet: { ...settings.quiet, on: v } })} />} />
            {active && settings.quiet.on ? <ListRow title="From" right={<Text style={styles.time}>{clock(settings.quiet.from)}</Text>} onPress={time("from")} /> : null}
            {active && settings.quiet.on ? <ListRow title="To" right={<Text style={styles.time}>{clock(settings.quiet.to)}</Text>} onPress={time("to")} /> : null}
          </Section>
          {!user ? <EmptyState compact title="Sign in to follow lines" body="Notifications are about the lines, players and teams you save." action={<Button size="sm" label="Sign in" onPress={openSignIn} />} /> : null}
          <Text style={styles.note}>While this is on, the server keeps this phone&apos;s push token, these switches and your saved lines, players and teams. Turning it off removes them.</Text>
        </ScrollView>
      )}
      <PickerSheet visible={!!picking} onClose={() => setPicking(null)} title={picking === "to" ? "Quiet until" : "Quiet from"} action="Set time"
        onAction={() => { if (picking) apply({ quiet: { ...settings.quiet, [picking]: pick * 30 } }); setPicking(null); }}>
        {picking ? <Wheel key={picking} items={TIMES} index={pick} onChange={setPick} label="Time" /> : null}
      </PickerSheet>
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.group, paddingHorizontal: space.gutter, paddingTop: space.snug },
  time: { ...type.body, color: color.foreground },
  note: { ...type.footnote, color: color["muted-foreground"] },
});
