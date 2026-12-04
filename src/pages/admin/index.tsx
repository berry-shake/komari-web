import { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Button, Callout, Card, Dialog, DropdownMenu, Flex, SegmentedControl, Select, Text, TextField } from "@radix-ui/themes";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog.tsx";
import { errorMessage, forEachNode, nodeApi, type Node } from "@/components/admin/nodes/api.ts";
import { InstallCommandDialog } from "@/components/admin/nodes/InstallCommandDialog.tsx";
import { NodeDetailDrawer } from "@/components/admin/nodes/NodeDetailDrawer.tsx";
import { NodeEditor, type EditorTab } from "@/components/admin/nodes/NodeEditor.tsx";
import { NodeList } from "@/components/admin/nodes/NodeList.tsx";
import { addTags, expiresSoon, formatTags, groupsOf, commonVersion, matchesSearch, move, orderWeights, parseTags, type Tag } from "@/components/admin/nodes/model.ts";
import { TagInput } from "@/components/admin/nodes/TagInput.tsx";
import { useLiveStatus, type LiveMap } from "@/components/admin/nodes/useLiveStatus.ts";

type Filter = "all" | "online" | "offline" | "expiring";

/** The node list, refreshed every 10 seconds while the page is visible. */
function useNodes() {
  const [nodes, setNodes] = useState<Node[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/client/list");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const list: Node[] = await response.json();
      setNodes([...list].sort((a, b) => a.weight - b.weight));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void reload(), 10_000);
    return () => window.clearInterval(timer);
  }, [reload]);
  return { nodes, setNodes, error, reload };
}

const isOnline = (node: Node, live: LiveMap | null) => !!live?.[node.uuid]?.online;

function AddNodeDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (node: { name: string; token: string }) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const submit = async () => {
    setPending(true);
    try {
      const { token } = await nodeApi.add(name.trim());
      onAdded({ name: name.trim(), token });
    } catch (e) {
      toast.error(t("node_admin.add_failed", { message: errorMessage(e) }));
      setPending(false);
    }
  };
  return (
    <Dialog.Root open onOpenChange={(open) => !open && !pending && onClose()}>
      <Dialog.Content maxWidth="420px">
        <Dialog.Title>{t("admin.nodeTable.addNode")}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="3">
          {t("node_admin.add_help")}
        </Dialog.Description>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <TextField.Root autoFocus value={name} placeholder={t("admin.nodeTable.nameOptional")} onChange={(e) => setName(e.target.value)} />
          <Flex justify="end" gap="3" mt="4">
            <Dialog.Close>
              <Button type="button" variant="soft" color="gray" disabled={pending}>
                {t("cancel")}
              </Button>
            </Dialog.Close>
            <Button type="submit" disabled={pending}>
              {pending ? t("working") : t("node_admin.add_and_install")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

type BatchKind = "group" | "tags";

function BatchDialog({ kind, count, groups, onClose, onApply }: { kind: BatchKind; count: number; groups: string[]; onClose: () => void; onApply: (value: string | Tag[]) => Promise<void> }) {
  const { t } = useTranslation();
  const [group, setGroup] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    setPending(true);
    await onApply(kind === "group" ? group.trim() : tags);
    setPending(false);
  };
  return (
    <Dialog.Root open onOpenChange={(open) => !open && !pending && onClose()}>
      <Dialog.Content maxWidth="440px">
        <Dialog.Title>{t(kind === "group" ? "node_admin.batch_group_title" : "node_admin.batch_tags_title", { count })}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="3">
          {t(kind === "group" ? "node_admin.batch_group_help" : "node_admin.batch_tags_help")}
        </Dialog.Description>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {kind === "group" ? (
            <>
              <TextField.Root autoFocus list="batch-groups" value={group} placeholder={t("node_admin.group_placeholder")} onChange={(e) => setGroup(e.target.value)} />
              <datalist id="batch-groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </>
          ) : (
            <TagInput value={tags} onChange={setTags} />
          )}
          <Flex justify="end" gap="3" mt="4">
            <Dialog.Close>
              <Button type="button" variant="soft" color="gray" disabled={pending}>
                {t("cancel")}
              </Button>
            </Dialog.Close>
            <Button type="submit" disabled={pending || (kind === "tags" && tags.length === 0)}>
              {pending ? t("working") : t("node_admin.apply")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

export default function NodesPage() {
  const { t } = useTranslation();
  const { nodes, setNodes, error, reload } = useNodes();
  const live = useLiveStatus();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [group, setGroup] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ node: Node; tab: EditorTab } | null>(null);
  const [installing, setInstalling] = useState<{ name: string; token: string } | null>(null);
  const [detail, setDetail] = useState<Node | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Node[] | null>(null);
  const [batch, setBatch] = useState<BatchKind | null>(null);
  const [pending, setPending] = useState(false);

  const all = useMemo(() => nodes ?? [], [nodes]);
  const groups = useMemo(() => groupsOf(all), [all]);
  const newest = useMemo(() => commonVersion(all), [all]);
  const counts = useMemo(
    () => ({
      all: all.length,
      online: all.filter((n) => isOnline(n, live)).length,
      offline: all.filter((n) => !isOnline(n, live)).length,
      expiring: all.filter((n) => expiresSoon(n.expired_at)).length,
    }),
    [all, live],
  );
  const visible = all.filter(
    (node) =>
      matchesSearch(node, query) &&
      (!group || node.group === group) &&
      (filter === "all" ||
        (filter === "online" && isOnline(node, live)) ||
        (filter === "offline" && !isOnline(node, live)) ||
        (filter === "expiring" && expiresSoon(node.expired_at))),
  );
  const filtered = visible.length !== all.length;
  const picked = all.filter((node) => selected.has(node.uuid));

  // Drop selections of nodes that no longer exist.
  useEffect(() => {
    if (!nodes) return;
    setSelected((current) => {
      const next = new Set([...current].filter((uuid) => nodes.some((n) => n.uuid === uuid)));
      return next.size === current.size ? current : next;
    });
  }, [nodes]);

  const select = (uuid: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(uuid);
      else next.delete(uuid);
      return next;
    });
  const selectAll = (checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const node of visible) {
        if (checked) next.add(node.uuid);
        else next.delete(node.uuid);
      }
      return next;
    });

  const reorder = async (from: string, to: string) => {
    if (!nodes || filtered) return;
    const ordered = move(nodes, nodes.findIndex((n) => n.uuid === from), nodes.findIndex((n) => n.uuid === to));
    setNodes(ordered);
    try {
      await nodeApi.order(orderWeights(ordered.map((n) => n.uuid)));
    } catch (e) {
      toast.error(t("node_admin.order_failed", { message: errorMessage(e) }));
    }
    void reload();
  };

  const runBatch = async (targets: Node[], action: (node: Node) => Promise<unknown>, done: string) => {
    setPending(true);
    const failed = await forEachNode(targets, action);
    setPending(false);
    if (failed.length) {
      toast.error(t("node_admin.batch_failed", { count: failed.length, total: targets.length }), {
        description: failed.map((f) => `${f.node.name}: ${f.error}`).join("\n"),
      });
    } else toast.success(done);
    await reload();
    return failed;
  };

  const remove = async (targets: Node[]) => {
    const failed = await runBatch(
      targets,
      (node) => nodeApi.remove(node.uuid),
      targets.length === 1 ? t("node_admin.deleted", { name: targets[0].name }) : t("node_admin.batch_deleted", { count: targets.length }),
    );
    setRemoving(null);
    setSelected((current) => new Set([...current].filter((uuid) => failed.some((f) => f.node.uuid === uuid))));
  };

  const applyBatch = async (value: string | Tag[]) => {
    const done = t("node_admin.batch_updated", { count: picked.length });
    if (typeof value === "string") await runBatch(picked, (node) => nodeApi.edit(node.uuid, { group: value }), done);
    else
      await runBatch(
        picked,
        (node) => nodeApi.edit(node.uuid, { tags: formatTags(addTags(parseTags(node.tags), value.map((tag) => formatTags([tag])))) }),
        done,
      );
    setBatch(null);
  };

  const setHidden = (hidden: boolean) =>
    runBatch(picked, (node) => nodeApi.edit(node.uuid, { hidden }), t("node_admin.batch_updated", { count: picked.length }));

  const clearFilters = () => {
    setQuery("");
    setFilter("all");
    setGroup("");
  };

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: t("node_admin.filter_all") },
    { value: "online", label: live ? t("node_admin.filter_online_count", { count: counts.online }) : t("node_admin.filter_online") },
    { value: "offline", label: live ? t("node_admin.filter_offline_count", { count: counts.offline }) : t("node_admin.filter_offline") },
    { value: "expiring", label: t("node_admin.filter_expiring", { count: counts.expiring }) },
  ];

  const summary =
    nodes &&
    [
      t("node_admin.summary_total", { count: counts.all }),
      live && t("node_admin.summary_online", { count: counts.online }),
      live && counts.offline > 0 && t("node_admin.summary_offline", { count: counts.offline }),
      counts.expiring > 0 && t("node_admin.summary_expiring", { count: counts.expiring }),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <Flex direction="column" gap="4" className="p-4">
      <Flex justify="between" align="start" gap="3" wrap="wrap">
        <Box>
          <Text as="div" size="6" weight="bold">
            {t("node_admin.title")}
          </Text>
          <Text as="p" color="gray" size="2">
            {summary || t("loading")}
          </Text>
        </Box>
        <Button onClick={() => setAdding(true)}>
          <Plus size={15} aria-hidden />
          {t("admin.nodeTable.addNode")}
        </Button>
      </Flex>

      {error && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>{t("node_admin.load_failed", { message: error })}</Callout.Text>
        </Callout.Root>
      )}

      {nodes && nodes.length > 0 && (
        <Flex gap="2" align="center" wrap="wrap">
          <TextField.Root className="min-w-[14rem] flex-1 sm:max-w-[22rem]" value={query} placeholder={t("node_admin.search_placeholder")} onChange={(e) => setQuery(e.target.value)} aria-label={t("node_admin.search_placeholder")}>
            <TextField.Slot>
              <Search size={14} aria-hidden />
            </TextField.Slot>
            {query && (
              <TextField.Slot side="right">
                <button type="button" className="cursor-pointer" onClick={() => setQuery("")} aria-label={t("node_admin.clear_search")}>
                  <X size={14} />
                </button>
              </TextField.Slot>
            )}
          </TextField.Root>
          {/* Counts wait for the first status poll; until then everything would read as offline. */}
          <Box display={{ initial: "none", sm: "block" }}>
            <SegmentedControl.Root value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              {filters.map((f) => (
                <SegmentedControl.Item key={f.value} value={f.value}>
                  {f.label}
                </SegmentedControl.Item>
              ))}
            </SegmentedControl.Root>
          </Box>
          <Box display={{ initial: "block", sm: "none" }}>
            <Select.Root value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <Select.Trigger aria-label={t("node_admin.column_status")} />
              <Select.Content>
                {filters.map((f) => (
                  <Select.Item key={f.value} value={f.value}>
                    {f.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Box>
          {groups.length > 0 && (
            <Select.Root value={group || "*"} onValueChange={(v) => setGroup(v === "*" ? "" : v)}>
              <Select.Trigger aria-label={t("common.group")} />
              <Select.Content>
                <Select.Item value="*">{t("node_admin.all_groups")}</Select.Item>
                {groups.map((g) => (
                  <Select.Item key={g} value={g}>
                    {g}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          )}
        </Flex>
      )}

      {picked.length > 0 && (
        <Card size="1" style={{ background: "var(--accent-a3)" }}>
          <Flex align="center" justify="between" gap="2" wrap="wrap">
            <Text size="2" weight="medium">
              {t("node_admin.selected", { count: picked.length })}
            </Text>
            <Flex gap="2" wrap="wrap" align="center">
              <Button size="1" variant="soft" disabled={pending} onClick={() => setBatch("group")}>
                {t("node_admin.batch_group")}
              </Button>
              <Button size="1" variant="soft" disabled={pending} onClick={() => setBatch("tags")}>
                {t("node_admin.batch_tags")}
              </Button>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <Button size="1" variant="soft" disabled={pending}>
                    {t("node_admin.batch_visibility")}
                    <ChevronDown size={13} aria-hidden />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content>
                  <DropdownMenu.Item onSelect={() => void setHidden(true)}>{t("node_admin.batch_hide")}</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => void setHidden(false)}>{t("node_admin.batch_show")}</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
              <Button size="1" variant="soft" color="red" disabled={pending} onClick={() => setRemoving(picked)}>
                {t("delete")}
              </Button>
              <Button size="1" variant="ghost" color="gray" onClick={() => setSelected(new Set())}>
                {t("node_admin.clear_selection")}
              </Button>
            </Flex>
          </Flex>
        </Card>
      )}

      {!nodes && !error && <Text color="gray">{t("loading")}</Text>}
      {nodes && nodes.length === 0 && (
        <Card size="3">
          <Flex direction="column" align="center" gap="2" py="4">
            <Text weight="bold">{t("node_admin.empty_title")}</Text>
            <Text size="2" color="gray" align="center">
              {t("node_admin.empty_hint")}
            </Text>
            <Button mt="2" onClick={() => setAdding(true)}>
              <Plus size={15} aria-hidden />
              {t("admin.nodeTable.addNode")}
            </Button>
          </Flex>
        </Card>
      )}
      {nodes && nodes.length > 0 && visible.length === 0 && (
        <Card size="2">
          <Flex direction="column" align="center" gap="2" py="3">
            <Text size="2" color="gray">
              {t("node_admin.no_match")}
            </Text>
            <Button size="1" variant="soft" onClick={clearFilters}>
              {t("node_admin.clear_filters")}
            </Button>
          </Flex>
        </Card>
      )}
      {visible.length > 0 && (
        <NodeList
          nodes={visible}
          live={live}
          latestVersion={newest}
          selected={selected}
          onSelect={select}
          onSelectAll={selectAll}
          sortable={!filtered}
          onMove={(from, to) => void reorder(from, to)}
          onEdit={(node, tab = "basic") => setEditing({ node, tab })}
          onInstall={(node) => setInstalling({ name: node.name, token: node.token })}
          onDetail={setDetail}
          onDelete={(node) => setRemoving([node])}
          onChanged={() => void reload()}
        />
      )}

      {editing && (
        <NodeEditor
          key={editing.node.uuid}
          node={editing.node}
          tab={editing.tab}
          groups={groups}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
      {installing && <InstallCommandDialog name={installing.name} token={installing.token} onClose={() => setInstalling(null)} />}
      {detail && <NodeDetailDrawer node={detail} onClose={() => setDetail(null)} />}
      {adding && (
        <AddNodeDialog
          onClose={() => setAdding(false)}
          onAdded={(node) => {
            setAdding(false);
            toast.success(t("node_admin.added", { name: node.name || t("node_admin.new_node") }));
            setInstalling({ name: node.name || t("node_admin.new_node"), token: node.token });
            void reload();
          }}
        />
      )}
      {batch && <BatchDialog kind={batch} count={picked.length} groups={groups} onClose={() => setBatch(null)} onApply={applyBatch} />}
      {removing && (
        <ConfirmDialog
          title={removing.length === 1 ? t("node_admin.delete_title", { name: removing[0].name }) : t("node_admin.batch_delete_title", { count: removing.length })}
          description={
            removing.length === 1
              ? t("node_admin.delete_help")
              : t("node_admin.batch_delete_help", {
                  names: removing
                    .slice(0, 5)
                    .map((n) => n.name)
                    .join(t("node_admin.list_separator")),
                  more: removing.length > 5 ? t("node_admin.and_more", { count: removing.length - 5 }) : "",
                })
          }
          confirmLabel={t("delete")}
          pending={pending}
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Flex>
  );
}
