import { useQuery } from "@tanstack/react-query";

/** The viewer's ISO country from the edge (`/api/geo`), once per visit; "" when unknown (local dev, headers missing). */
export function useCountry(): string {
  return useQuery({
    queryKey: ["geo-country"],
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async () => {
      const r = await fetch("/api/geo");
      if (!r.ok) return "";
      const j = await r.json();
      return String(j?.country || "").toUpperCase();
    },
  }).data || "";
}
