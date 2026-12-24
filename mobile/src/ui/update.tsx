import { useEffect } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { checkBuild, checkDue, checkNow, checkOta, dismissUpdate, download, INSTALLED, restart, useUpdate } from "@/lib/update-store";
import { shouldPrompt } from "@/lib/update-version";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { ListRow } from "@/ui/list";
import { Sheet, SheetHead } from "@/ui/sheet";
import { Text } from "@/ui/text";
import { color, icon, space, type } from "@/ui/tokens";

const TABS = ["/", "/props", "/fancy", "/leagues", "/tips"];

/**
 * Mounted once in the root layout. Checks after launch and on return to the app; offers an optional new build in a sheet (only on a tab's first page, so nothing opened is interrupted);
 * covers the app only for a build below the published minimum.
 */
export function UpdateHost() {
  const { kind, release, dismissed, checking } = useUpdate();
  const path = usePathname();
  useEffect(() => {
    // after the first screen and its data, never competing with start-up
    const build = setTimeout(() => { void checkBuild(); }, 5_000);
    const ota = setTimeout(() => { void checkOta(); }, 12_000);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") checkDue(); });
    return () => { clearTimeout(build); clearTimeout(ota); sub.remove(); };
  }, []);
  if (kind === "required") {
    return (
      <View style={styles.block} accessibilityViewIsModal>
        <EmptyState
          title="Update needed"
          body={`Version ${INSTALLED} no longer works with Fancy.cash. Install version ${release?.latest} to carry on.${release?.notes ? `\n${release.notes}` : ""}`}
          action={
            <View style={styles.actions}>
              <Button label="Download update" onPress={download} />
              <Button variant="secondary" size="sm" label="Check again" busy={checking} onPress={() => { void checkNow(); }} />
            </View>
          }
        />
      </View>
    );
  }
  return (
    <Sheet visible={shouldPrompt(kind, release, dismissed) && TABS.includes(path)} onClose={dismissUpdate}>
      <SheetHead title="Update available" onClose={dismissUpdate} />
      <Text style={styles.body}>{`Version ${release?.latest} is out. You have ${INSTALLED}.${release?.notes ? `\n${release.notes}` : ""}`}</Text>
      <View style={styles.actions}>
        <Button label="Download" onPress={() => { dismissUpdate(); download(); }} />
        <Button variant="secondary" label="Not now" onPress={dismissUpdate} />
      </View>
    </Sheet>
  );
}

/** The current version and the one thing to do about updates: check, restart into a downloaded one, or download a new build. */
export function UpdateRow() {
  const { kind, release, otaReady, checking, checked } = useUpdate();
  const newer = kind !== "none" && release;
  const title = newer ? `Download version ${release.latest}` : otaReady ? "Restart to update" : "Check for updates";
  const note = checking ? "Checking…" : newer || otaReady ? "Update ready" : checked === "failed" ? "Could not check" : checked === "latest" ? "Up to date" : "";
  return (
    <ListRow
      first
      chevron={false}
      left={<Ionicons name="refresh-outline" size={icon.md} color={color["muted-foreground"]} />}
      title={title}
      sub={`Version ${INSTALLED}${note ? ` · ${note}` : ""}`}
      onPress={newer ? download : otaReady ? restart : () => { void checkNow(); }}
    />
  );
}

const styles = StyleSheet.create({
  block: { ...StyleSheet.absoluteFill, backgroundColor: color.background, justifyContent: "center", padding: space.gutter },
  body: { ...type.callout, color: color["muted-foreground"], textAlign: "center" },
  actions: { gap: space.snug, alignSelf: "stretch", paddingTop: space.snug },
});
