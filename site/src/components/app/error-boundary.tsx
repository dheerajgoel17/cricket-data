import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/analytics";

/** A page that throws (or whose script is gone after a deploy) shows a way back instead of a blank screen; a script that is gone reloads by itself, since the new deploy has it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error, _info: ErrorInfo) { reportError("render", e); if (/dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(String(e?.message))) reloadOnce(); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-[50svh] flex-col items-center justify-center gap-stack p-inset text-center">
        <p className="text-body font-label">This page did not load.</p>
        <p className="text-callout text-muted-foreground">The site was probably updated while it was open.</p>
        <Button onClick={() => location.reload()}>Reload</Button>
      </div>
    );
  }
}

/** Reload the page after a deploy removed its script. Again later is fine (another deploy); twice within a minute would be a loop, so the boundary shows instead. */
export function reloadOnce(now = Date.now()) {
  try {
    if (now - Number(sessionStorage.getItem("reloaded-after-deploy") || 0) < 60_000) return;
    sessionStorage.setItem("reloaded-after-deploy", String(now));
  } catch { /* storage blocked: reload anyway */ }
  location.reload();
}
