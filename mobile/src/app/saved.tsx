/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { Share, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { FORMATS } from "@cricket/engine/util.js";
import { propStatLabel } from "@cricket/engine/props-view.js";
import { useAuth } from "@/lib/auth";
import { push } from "@/lib/nav";
import { playerLabel } from "@/lib/player-label";
import { parsePropKey, useSaved } from "@/lib/saved";
import { rowStatLabel } from "@/lib/stat-label";
import { useStore } from "@/lib/use-store";
import { Button } from "@/ui/button";
import { ExpandableFab } from "@/ui/expandable-fab";
import { shareText } from "@/ui/expandable-fab-layout";
import { EmptyState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { Working } from "@/ui/motion";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { PageHeader, RoundButton } from "@/ui/page-header";
import { Ionicons } from "@expo/vector-icons";
import { PlayerAvatar } from "@/ui/player-avatar";
import { Text } from "@/ui/text";
import { toast } from "@/ui/toast";
import { color, d, icon, space, t } from "@/ui/tokens";
import { WalletStack } from "@/ui/wallet-stack";
import { CARD_HEIGHT, PEEK } from "@/ui/wallet-layout";

/** Room under the card stack so the round button never sits on the last card. */
const FAB_ROOM = 64;

type Line = { id: string; key: string; idx: number; stat: string; line: number; fmt: string };

/** The watchlist's priced lines as a Wallet-style stack (`WalletStack`): the player and stat show on the strip, a tap opens the card to its actions. */
export default function Saved() {
  const inset = useScreenInsets(false);
  const { user, openSignIn } = useAuth();
  const { list, toggle, clearAll } = useSaved();
  const stats = useStore();
  const store: any = stats.data?.store;
  const lines = useMemo<Line[]>(() => list.flatMap((key) => {
    const p = parsePropKey(key);
    return p ? [{ id: key, key, idx: p.idx, stat: p.stat, line: p.line, fmt: FORMATS[p.fmt] ?? "" }] : [];
  }), [list]);

  const body = !user ? (
    <EmptyState title="Sign in to see your saved lines" body="Lines you star or swipe to save are kept on your account." action={<Button label="Sign in" onPress={openSignIn} />} />
  ) : !store ? <Working label="Loading…" fill /> : !lines.length ? (
    <EmptyState title="No saved lines yet" body="Swipe a prop row left, or tap its star, to keep the line here." />
  ) : (
    <WalletStack
      data={lines}
      inset={{ top: space.snug, bottom: inset.bottom + space.stack + FAB_ROOM }}
      renderCard={(l) => (
        <View style={styles.face}>
          <View style={styles.strip}>
            <PlayerAvatar pid={store.P.id[l.idx]} team={store.teamName(store.P.tm[l.idx])} size={28} name={playerLabel(store, null, l.idx)} />
            <Text style={styles.name} numberOfLines={1}>{playerLabel(store, null, l.idx)}</Text>
            <Text style={styles.fmt}>{l.fmt}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.stat} numberOfLines={1}>{rowStatLabel(l.stat, propStatLabel(l.stat))}</Text>
            <Text style={styles.figure}>{l.line}</Text>
          </View>
        </View>
      )}
      renderDetails={(l, { close }) => (
        <View style={styles.actions}>
          <Button flex={1} label="Open player" onPress={() => push("/player/" + l.idx)} />
          <Button flex={1} variant="secondary" label="Remove" onPress={() => {
            close();
            // the card settles back first, then leaves the list
            setTimeout(() => { toggle(l.key); toast("Removed"); void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }, 320);
          }} />
        </View>
      )}
    />
  );
  return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>
      <PageHeader title="Saved lines" right={<RoundButton label="Notification settings" onPress={() => push("/notifications")}><Ionicons name="notifications-outline" size={icon.md} color={color.foreground} /></RoundButton>} />
      <View style={styles.body}>{body}</View>
      {user && store && lines.length ? (
        <ExpandableFab bottom={inset.bottom + space.stack} label="List actions" actions={[
          { key: "share", label: "Share list", icon: "share-outline", onPress: () => { void Share.share({ message: shareText(lines.map((l) => ({ name: playerLabel(store, null, l.idx), stat: rowStatLabel(l.stat, propStatLabel(l.stat)), line: l.line }))) }); } },
          { key: "clear", label: "Clear all", icon: "trash-outline", destructive: true, onPress: () => { clearAll(); toast("Cleared"); void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } },
        ]} />
      ) : null}
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: space.gutter },
  face: { height: CARD_HEIGHT },
  strip: { height: PEEK, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.snug },
  name: { ...t.calloutStrong, color: color.foreground, flex: 1 },
  fmt: { ...t.footnoteLabel, color: color["muted-foreground"] },
  line: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.snug },
  stat: { ...t.calloutLabel, color: color["muted-foreground"], flex: 1 },
  figure: { ...d.title, color: color.foreground },
  actions: { flexDirection: "row", gap: space.snug, padding: space.snug },
});
