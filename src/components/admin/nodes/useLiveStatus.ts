import { useEffect, useState } from "react";
import { useRPC2Call } from "@/contexts/RPC2Context";

export type LiveStatus = {
  online: boolean;
  cpu: number;
  ram: number;
  ram_total: number;
  disk: number;
  disk_total: number;
  uptime: number;
};

/** uuid → latest report; a node missing here has not reported since the server started. */
export type LiveMap = Record<string, LiveStatus>;

/** Polls the latest report of every node while the page is visible. */
export function useLiveStatus(intervalMs = 5000) {
  const { call } = useRPC2Call();
  const [live, setLive] = useState<LiveMap | null>(null);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let timer: number | undefined;
    const tick = async () => {
      running = true;
      if (document.visibilityState === "visible") {
        try {
          const result = await call<undefined, Record<string, LiveStatus>>("common:getNodesLatestStatus");
          if (!stopped) setLive(result ?? {});
        } catch {
          // Keep the last known state; the next poll retries.
        }
      }
      running = false;
      if (!stopped) timer = window.setTimeout(tick, intervalMs);
    };
    // Refresh at once when the page comes back instead of waiting for the timer.
    const onVisible = () => {
      if (document.visibilityState !== "visible" || stopped || running) return;
      window.clearTimeout(timer);
      void tick();
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [call, intervalMs]);

  return live;
}
