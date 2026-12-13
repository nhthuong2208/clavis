"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";
import { toast } from "sonner";
import { useSupabase } from "@/hooks/use-supabase";
import { flushOutbox, getOutbox, refreshSnapshot } from "@/lib/offline/review-store";
import { loadStudySettings } from "@/lib/settings";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/**
 * PWA glue (PLAN Phase 6), mounted once in the app layout:
 * registers the service worker, keeps an offline snapshot of the review queue,
 * replays reviews made offline when the connection returns, and shows an offline banner.
 */
export function OfflineSync() {
  const sb = useSupabase();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(async () => {
        const reg = await navigator.serviceWorker.ready;
        reg.active?.postMessage({ type: "warm" });
      })
      .catch((e) => console.warn("Service worker registration failed", e));
  }, []);

  useEffect(() => {
    if (!online) {
      void getOutbox().then((o) => setPending(o.length));
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const saved = await flushOutbox(sb);
        if (saved > 0) toast.success(`Đã đồng bộ ${saved} lượt ôn làm khi offline.`);
        if (cancelled) return;
        setPending((await getOutbox()).length);
        await refreshSnapshot(sb, await loadStudySettings(sb));
      } catch {
        /* still offline or signed out: try again on the next "online" event */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [online, sb]);

  if (online) return null;
  return (
    <div
      role="status"
      className="bg-muted text-muted-foreground fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 px-4 pt-[calc(0.375rem+env(safe-area-inset-top))] pb-1.5 text-xs"
    >
      <WifiOffIcon className="size-3.5" />
      Đang offline — vẫn ôn được{pending > 0 ? ` (${pending} lượt chờ đồng bộ)` : ""}, sẽ đồng bộ khi có mạng.
    </div>
  );
}
