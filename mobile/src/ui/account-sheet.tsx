import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/lib/auth";
import { push } from "@/lib/nav";
import { Button } from "@/ui/button";
import { Sheet, SheetHead } from "@/ui/sheet";
import { Text } from "@/ui/text";
import { UpdateRow } from "@/ui/update";
import { color, icon, space, type } from "@/ui/tokens";

/** The signed-in account menu behind the header's account button: who is signed in, Saved lines, Notifications, Sign out. (Signed out, the button opens the sign-in sheet instead.) */
export function AccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user, signOut } = useAuth();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetHead title="Account" onClose={onClose} />
      <View style={styles.body}>
        <View style={styles.who}>
          <Ionicons name="person-circle-outline" size={icon.lg} color={color["muted-foreground"]} />
          <Text style={styles.email} numberOfLines={1}>{user?.email ?? "Signed in"}</Text>
        </View>
        <Button variant="secondary" label="Saved lines" icon={<Ionicons name="star-outline" size={icon.md} color={color.foreground} />} onPress={() => { onClose(); push("/saved"); }} />
        <Button variant="secondary" label="Notifications" icon={<Ionicons name="notifications-outline" size={icon.md} color={color.foreground} />} onPress={() => { onClose(); push("/notifications"); }} />
        <Button variant="secondary" label="Sign out" icon={<Ionicons name="log-out-outline" size={icon.md} color={color.destructive} />} onPress={() => { onClose(); void signOut(); }} />
        <UpdateRow />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.snug, paddingHorizontal: space.group, paddingBottom: space.stack },
  who: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingVertical: space.snug },
  email: { ...type.body, color: color.foreground, flex: 1 },
});
