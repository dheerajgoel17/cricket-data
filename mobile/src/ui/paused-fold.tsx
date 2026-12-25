import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Button } from "@/ui/button";
import { space } from "@/ui/tokens";

/** Rows no book is offering, folded under the open ones: the count, and the rows on request. The site's `paused-fold.tsx`. */
export function PausedFold({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!count) return null;
  return (
    <View style={{ gap: space.snug }}>
      <View style={{ alignItems: "center", paddingTop: space.snug }}>
        <Button variant="secondary" size="sm" label={`${open ? "Hide" : "Show"} ${count} paused ${count === 1 ? "line" : "lines"}`} onPress={() => setOpen(!open)} />
      </View>
      {open ? children : null}
    </View>
  );
}
