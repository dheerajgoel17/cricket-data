import { useQuery } from "@tanstack/react-query";

export type Geo = { country: string; region: string };
const NONE: Geo = { country: "", region: "" };

/** The viewer's ISO country and region from the edge (`/api/geo`), once per visit; "" when unknown (local dev, headers missing). */
export const useGeo = (): Geo => useGeoState().geo;

/** The same, and whether the answer is in (or could not be had). */
export function useGeoState(): { geo: Geo; settled: boolean } {
  const q = useQuery({
    queryKey: ["geo-country"],
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async (): Promise<Geo> => {
      const r = await fetch("/api/geo");
      if (!r.ok) return NONE;
      const j = await r.json();
      return { country: String(j?.country || "").toUpperCase(), region: String(j?.region || "").toUpperCase() };
    },
  });
  return { geo: q.data || NONE, settled: !q.isPending };
}

export const useCountry = (): string => useGeo().country;
