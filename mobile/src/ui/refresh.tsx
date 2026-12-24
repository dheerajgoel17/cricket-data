import { useCallback, useState } from "react";
import { RefreshControl } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { color } from "@/ui/tokens";

/**
 * The platform's own pull-to-refresh for a subpage (tabs use the liquid one). It refetches what the open screen is reading; the stats history is left alone, being large and
 * changing only on a rebuild. `offset` clears a header that floats over the page. Pass the result straight to `refreshControl`.
 */
export function useRefresh(offset = 0) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const go = useCallback(() => {
    setBusy(true);
    void client.refetchQueries({ type: "active", predicate: (q) => !HEAVY.has(String(q.queryKey[0])) }).finally(() => setBusy(false));
  }, [client]);
  return <RefreshControl refreshing={busy} onRefresh={go} progressViewOffset={offset} tintColor={color.foreground} colors={[color.primary]} progressBackgroundColor={color.card} />;
}
const HEAVY = new Set(["stats-store"]);
