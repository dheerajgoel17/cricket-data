import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { push } from "@/lib/nav";
import { notifications, offered, markOffered, readRegistration, readSettings } from "@/lib/push";
import { appPathFromData, onNewToken } from "@/lib/push-core";
import { onSavedChange } from "@/lib/saved";
import { usePush } from "@/lib/use-push";
import { Button } from "@/ui/button";
import { Sheet, SheetHead } from "@/ui/sheet";
import { Text } from "@/ui/text";
import { toast } from "@/ui/toast";
import { color, space, type } from "@/ui/tokens";

/** Long enough after the first screen that the sync never competes with it. */
const START_MS = 6000;

/**
 * Mounted once in the root layout: shows notifications that arrive while the app is open (unless their switch is off), opens the right screen on a tap, keeps the server's copy of the
 * switches and saved list current, and offers notifications after the first saved line. The system's permission prompt never appears without a tap on "Turn on".
 */
export function NotificationsHost() {
  const { settings, turnOn, sync } = usePush();
  const { user } = useAuth();
  const [offer, setOffer] = useState(false);
  const run = useRef(sync);
  useEffect(() => { run.current = sync; }, [sync]); // declared first, so the effects below read this render's sync

  useEffect(() => {
    const n = notifications();
    if (!n) return;
    n.setNotificationHandler({
      handleNotification: async (note) => {
        const s = readSettings(), category = String((note.request.content.data as { category?: unknown } | null)?.category ?? "");
        const show = s.on && s.prefs[category] !== false;
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
      },
    });
    const open = (response: Parameters<Parameters<typeof n.addNotificationResponseReceivedListener>[0]>[0] | null) => {
      if (!response) return;
      const path = appPathFromData(response.notification.request.content.data);
      n.clearLastNotificationResponse(); // or the next launch would open the same screen again
      if (path) push(path);
    };
    open(n.getLastNotificationResponse()); // the tap that started the app
    const tap = n.addNotificationResponseReceivedListener(open);
    const token = n.addPushTokenListener(onNewToken(readRegistration()?.token, () => { void run.current(); }));
    return () => { tap.remove(); token.remove(); };
  }, []);

  useEffect(() => {
    if (!notifications()) return;
    const t = setTimeout(() => { void run.current(); }, START_MS);
    const app = AppState.addEventListener("change", (s) => { if (s === "active") void run.current(); });
    const saved = onSavedChange((added) => {
      if (added && !offered() && !readSettings().on) setOffer(true);
      else void run.current();
    });
    return () => { clearTimeout(t); app.remove(); saved(); };
  }, [user?.id]);

  if (!notifications() || settings.on) return null;
  const close = () => { markOffered(); setOffer(false); };
  return (
    <Sheet visible={offer} onClose={close}>
      <SheetHead title="Notifications" onClose={close} />
      <View style={styles.body}>
        <Text style={styles.text}>Get told when a saved line is listed, moves or is settled, and when its match starts. You can change or turn this off at any time.</Text>
        <Button label="Turn on" onPress={() => { close(); void turnOn().then((r) => { if (r === "unavailable") toast("Notifications are not available in this build"); else if (r === "denied") push("/notifications"); }); }} />
        <Button variant="secondary" label="Not now" onPress={close} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.snug, paddingHorizontal: space.group, paddingBottom: space.stack },
  text: { ...type.body, color: color["muted-foreground"] },
});
