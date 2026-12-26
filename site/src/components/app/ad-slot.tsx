import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { type AdSlotId } from "@/lib/ad-slots";
import { clearAdEmpty, isAdEmptyCached, markAdEmpty } from "@/lib/ad-fill";
import { AD_SLOT, CLIENT, adsAllowed, whenAdsBlocked } from "@/lib/ads";
import { creativePublicUrl, fetchManualPlacement } from "@/lib/manual-ads";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

type Fill = "pending" | "filled" | "empty";

/**
 * Banner slot: manual creative (dashboard) overrides AdSense; if neither fills, `fallback` (or nothing) takes the place.
 * A Google unit is requested in view, at full width: AdSense asks publishers not to request hidden units and reveal them later.
 * So its place is a blank strip until the answer; unfilled, no answer in 4 s or a blocked script hands the place to `fallback`.
 */
export function AdSlot({ slotId, slot = AD_SLOT, className, fallback = null }: { slotId: AdSlotId; slot?: string; className?: string; fallback?: ReactNode }) {
  const { pathname } = useLocation();
  const manualQ = useQuery({
    queryKey: ["ad-placement", slotId],
    queryFn: () => fetchManualPlacement(slotId),
    staleTime: 60_000,
    retry: 1,
  });
  const manual = manualQ.data;
  const manualUrl = manual ? creativePublicUrl(manual.image_path) : "";
  const answered = () => (!!slot && isAdEmptyCached(slotId, slot) ? "empty" : "pending");
  const [fill, setFill] = useState<Fill>(answered);
  useEffect(() => { setFill(answered()); }, [pathname, slotId, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  // every place shares one unit id, so another place's empty answer must not take down a unit that is on screen
  const network = !manual && !!slot && adsAllowed(pathname) && fill !== "empty" && (fill === "filled" || !isAdEmptyCached(slotId, slot));
  const [ins, setIns] = useState<HTMLModElement | null>(null); // the effect follows the element, so a unit is never asked for before it is on the page
  const [img, setImg] = useState<"loading" | "ok" | "error">("loading"); // a manual creative draws its strip only once its image is on screen
  useEffect(() => { setImg("loading"); }, [manualUrl]);

  useEffect(() => {
    if (!ins) return;
    const giveUp = () => setFill((f) => {
      if (f === "filled") return f;
      markAdEmpty(slotId, slot);
      return "empty";
    });
    if (!ins.dataset.asked) {
      ins.dataset.asked = "1";
      try { ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle ||= []).push({}); } catch { giveUp(); }
    }
    const read = () => {
      const st = ins.getAttribute("data-ad-status");
      // AdSense reports "filled" for a blank fill too: an iframe of zero size (seen on a phone, `aswift_*`). Only a creative with a real size counts.
      if (st === "filled" && [...ins.querySelectorAll("iframe")].some((f) => f.getBoundingClientRect().height >= 24)) {
        clearAdEmpty(slotId, slot);
        setFill("filled");
      } else if (st === "unfilled") {
        markAdEmpty(slotId, slot);
        setFill("empty");
      }
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(ins, { attributes: true, childList: true, subtree: true });
    const t = window.setTimeout(giveUp, 4000); // also a blank "filled" answer, which would otherwise leave the strip blank for good
    const stop = whenAdsBlocked(giveUp);
    return () => { mo.disconnect(); window.clearTimeout(t); stop(); };
  }, [ins, slotId, slot]);

  if (manual && manualUrl) {
    if (img === "error") return null;
    return (
      <aside
        aria-label="Advertisement"
        className={cn(img === "ok" ? "-mx-gutter" : "pointer-events-none absolute h-0 w-full overflow-hidden border-0 opacity-0", img === "ok" && className)}
      >
        <a
          href={manual.href}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="block w-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => track("ad_click", { slot: slotId, source: "manual" })}
        >
          <img src={manualUrl} alt={manual.alt || manual.name} onLoad={() => setImg("ok")} onError={() => setImg("error")} className="mx-auto max-h-[calc(var(--row-min)*2.5)] w-full object-contain" />
        </a>
      </aside>
    );
  }

  if (!network) return <>{fallback}</>;

  return (
    <aside aria-label="Advertisement" data-ad-fill={fill} className={cn("-mx-gutter min-h-[calc(var(--row-min)*1.75)]", className)}>
      <span className="sr-only">Advertisement</span>
      {!manualQ.isLoading && <ins
        key={`${pathname}-${slotId}`}
        ref={setIns}
        className="adsbygoogle block w-full"
        data-ad-client={CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />}
    </aside>
  );
}
