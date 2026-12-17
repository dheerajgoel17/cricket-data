import { useEffect, useState } from "react";

/**
 * Loads the optional `matches.json` columns this view reads (`ov`, `fow`, `fowb`) from their own files and returns true once they are
 * in the store. A build that carries the column inline (an older data build) is ready at once; a failed read resolves ready so the
 * view shows its existing empty state instead of hanging.
 */
export function useMatchColumns(store: any, names: string[]): boolean {
  const key = names.join(",");
  const [loaded, setLoaded] = useState(() => names.every((n) => !!store?.M?.[n]));
  useEffect(() => {
    const wanted = key.split(",");
    if (!store?.M) return;
    if (wanted.every((n) => !!store.M[n])) { setLoaded(true); return; }
    let live = true;
    setLoaded(false);
    store.loadColumns(wanted).then(() => { if (live) setLoaded(true); }, () => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [store, store?.M, key]);
  return loaded;
}
