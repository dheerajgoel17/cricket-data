import { useEffect, useState } from "react";
import { useData } from "@/lib/data";

/**
 * Loads the optional `matches.json` columns this view reads (`ov`, `fow`, `fowb`) — each from its own content-hashed data file —
 * and returns true once they are in the store. A build that carries the column inline (an older data build) is ready at once.
 */
export function useMatchColumns(names: string[]): boolean {
  const { store } = useData();
  const key = names.join(",");
  const [loaded, setLoaded] = useState(() => names.every((n) => !!store?.M?.[n]));
  useEffect(() => {
    const wanted = key.split(",");
    if (wanted.every((n) => !!store?.M?.[n])) { setLoaded(true); return; }
    let live = true;
    setLoaded(false);
    store.loadColumns(wanted).then(() => { if (live) setLoaded(true); }, () => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [store, key]);
  return loaded;
}
