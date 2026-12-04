import type { NodeDetail } from "@/contexts/NodeDetailsContext";

export type Node = NodeDetail & {
  hidden?: boolean;
  tags?: string;
  currency?: string;
  auto_renewal?: boolean;
  traffic_limit?: number;
  traffic_limit_type?: string;
};

/** Fields the edit API accepts; only the ones present are changed. */
export type NodePatch = Partial<{
  name: string;
  group: string;
  tags: string;
  remark: string;
  public_remark: string;
  hidden: boolean;
  traffic_limit: number;
  traffic_limit_type: string;
  price: number;
  currency: string;
  billing_cycle: number;
  expired_at: string;
  auto_renewal: boolean;
}>;

async function post<T = unknown>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/admin/client${path}`, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let result: { status?: string; message?: string; error?: string } & T = {} as never;
  try {
    result = await response.json();
  } catch {
    // A proxy error page; the HTTP status says enough.
  }
  if (!response.ok || result.status === "error") throw new Error(result.message || result.error || `HTTP ${response.status}`);
  return result;
}

export const nodeApi = {
  add: (name: string) => post<{ uuid: string; token: string }>("/add", { name }),
  edit: (uuid: string, patch: NodePatch) => post(`/${uuid}/edit`, patch),
  remove: (uuid: string) => post(`/${uuid}/remove`),
  order: (weights: Record<string, number>) => post("/order", weights),
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs one request per node, a few at a time, and reports which failed. */
export async function forEachNode(nodes: Node[], action: (node: Node) => Promise<unknown>) {
  const failed: { node: Node; error: string }[] = [];
  const queue = [...nodes];
  const worker = async () => {
    for (let node = queue.shift(); node; node = queue.shift()) {
      try {
        await action(node);
      } catch (e) {
        failed.push({ node, error: errorMessage(e) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, nodes.length) }, worker));
  return failed;
}
