import { appPathFor } from "@/lib/web-links";

/** A link to the site that opened the app: the site's pages with another name in the app go to that screen (see `lib/web-links`). */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return appPathFor(path);
  } catch {
    return path;
  }
}
