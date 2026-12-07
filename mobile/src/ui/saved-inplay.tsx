/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { View, StyleSheet } from "react-native";
import { liveRows, savedRows } from "@cricket/engine/inplay-lines.js";
import { SubLines } from "@/ui/book-table";
import { Button } from "@/ui/button";
import { OverviewRow } from "@/ui/fancy-row";
import { Text } from "@/ui/text";
import { color, space, type } from "@/ui/tokens";

const SHOWN = 20;

/** The match's kept in-play lines and how each came out (the site's `SavedInplay`). Nothing while the file has none. */
export function SavedInplay({ doc, sides, book }: { doc: any; sides: string[]; book?: any }) {
  const [all, setAll] = useState(false);
  const rows: any[] = savedRows(doc, sides, "fancy");
  // `book` is the book doc the tables read: while the match has live lines those are the list
  if (!rows.length || (book && liveRows(book, { a: sides[0], b: sides[1] }).length)) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">In-play results</Text>
      <View>
        {(all ? rows : rows.slice(0, SHOWN)).map((r, i) => (
          <View key={r.key}>
          <OverviewRow
            separated={i > 0}
            sub={r.sub}
            r={{ label: r.label, team: r.team, pick: true, line: r.line ?? 0, edge: null, last: [], outcome: { text: r.outcome, tone: r.state === "graded" ? "hit" : r.state === "void" ? "void" : "muted" } }}
          />
          <SubLines lines={r.subLines} />
          </View>
        ))}
      </View>
      {rows.length > SHOWN ? <View style={styles.more}><Button variant="secondary" size="sm" label={all ? "Show fewer" : `Show all ${rows.length}`} onPress={() => setAll(!all)} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.snug, paddingTop: space.snug },
  heading: { ...type.footnote, textTransform: "uppercase", letterSpacing: 0.4, color: color["muted-foreground"], paddingHorizontal: space.gutter },
  more: { alignSelf: "flex-start", paddingHorizontal: space.gutter },
});
