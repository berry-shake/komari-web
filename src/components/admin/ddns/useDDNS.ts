import { useCallback, useEffect, useRef, useState } from "react";
import { ddnsApi, errorMessage, type DDNSNode, type DDNSRecord, type DDNSSettings } from "./api.ts";

// Background syncs and address-triggered syncs change records while the page is
// open, so it refreshes on its own while visible.
const POLL_MS = 30_000;

export function useDDNS() {
  const [settings, setSettings] = useState<DDNSSettings | null>(null);
  const [records, setRecords] = useState<DDNSRecord[] | null>(null);
  const [nodes, setNodes] = useState<DDNSNode[]>([]);
  const [error, setError] = useState("");
  // Bumped after every successful load so the logs panel can follow along.
  const [revision, setRevision] = useState(0);
  const controller = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    try {
      const [s, r, n] = await Promise.all([
        ddnsApi.settings(current.signal),
        ddnsApi.records(current.signal),
        ddnsApi.nodes(current.signal),
      ]);
      setSettings(s);
      setRecords(r);
      setNodes(n);
      setError("");
      setRevision((v) => v + 1);
    } catch (e) {
      if (!current.signal.aborted) setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    void reload();
    const timer = window.setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
      controller.current?.abort();
    };
  }, [reload]);

  const replaceRecord = useCallback((record: DDNSRecord) => {
    setRecords((list) => list && list.map((r) => (r.id === record.id ? record : r)));
  }, []);

  return { settings, records, nodes, error, revision, reload, replaceRecord };
}

/** Tracks which actions are in flight, so one slow action does not lock the page. */
export function usePending() {
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const active = useRef(new Set<string>());
  const run = useCallback(async <T,>(key: string, work: () => Promise<T>): Promise<T | undefined> => {
    if (active.current.has(key)) return undefined;
    active.current.add(key);
    setPending(new Set(active.current));
    try {
      return await work();
    } finally {
      active.current.delete(key);
      setPending(new Set(active.current));
    }
  }, []);
  const isPending = useCallback((key: string) => pending.has(key), [pending]);
  return { run, isPending, any: pending.size > 0 };
}
