import { useQuery } from "@tanstack/react-query";

export type LogoRow = { id: string; name: string; regions: string[]; site_url: string | null; logo_url: string };

/** Verified external logo URLs from `/api/broadcaster-logos` (the resolver's table). An hour in the browser; empty when the route or database is off. */
export function useBroadcasterLogos(): LogoRow[] {
  return useQuery({
    queryKey: ["broadcaster-logos"],
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await fetch("/api/broadcaster-logos");
      if (!r.ok) return [] as LogoRow[];
      const j = await r.json();
      return (Array.isArray(j?.rows) ? j.rows : []) as LogoRow[];
    },
  }).data || [];
}
