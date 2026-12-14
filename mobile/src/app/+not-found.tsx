import { usePathname } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { StyleSheet, View } from "react-native";
import { SITE_URL } from "@/lib/config";
import { push } from "@/lib/nav";
import { webUrlFor } from "@/lib/web-links";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { PageHeader } from "@/ui/page-header";
import { space } from "@/ui/tokens";

/**
 * A link the app has no screen for: usually a page that is only on the website (odds calculator, glossary, about). Offers that page on the web,
 * search, and home, in place of the router's default "Unmatched route" page.
 */
export default function NotFound() {
  const inset = useScreenInsets(false);
  const path = usePathname();
  const web = webUrlFor(SITE_URL, path);
  return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>
      <PageHeader title="Not in the app" />
      <View style={styles.body}>
        <EmptyState
          title="This page is on the website"
          body={web ? "The app does not have this page yet. You can open it on the web, or search for a player, team or match." : "The app does not have this page. Search for a player, team or match instead."}
          action={
            <View style={styles.actions}>
              {web ? <Button label="Open on the web" onPress={() => { void WebBrowser.openBrowserAsync(web); }} /> : null}
              <Button variant="secondary" label="Search" onPress={() => push("/search")} />
              <Button variant="secondary" label="Go home" onPress={() => push("/")} />
            </View>
          }
        />
      </View>
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.gutter, paddingTop: space.stack },
  actions: { gap: space.snug },
});
