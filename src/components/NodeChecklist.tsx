import { useMemo, useState } from "react";
import { Badge, Button, Checkbox, Flex, Text, TextField } from "@radix-ui/themes";
import { Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import Flag from "@/components/Flag";
import type { NodeDetail } from "@/contexts/NodeDetailsContext";
import { matchesSearch } from "@/components/admin/nodes/model.ts";
import { useLiveStatus } from "@/components/admin/nodes/useLiveStatus.ts";

const UNGROUPED = "\u0000";

/**
 * Picks nodes: search, whole groups at once, select all, clear or invert,
 * and a two-column list with each node's flag, online state and group.
 * Selected ids of nodes that no longer exist are kept until removed.
 */
export function NodeChecklist({
  nodes,
  value,
  onChange,
  listHeight = "min(50vh, 420px)",
}: {
  nodes: NodeDetail[];
  value: string[];
  onChange: (uuids: string[]) => void;
  listHeight?: string;
}) {
  const { t } = useTranslation();
  const live = useLiveStatus();
  const [query, setQuery] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const selected = useMemo(() => new Set(value), [value]);
  const sorted = useMemo(() => [...nodes].sort((a, b) => (a.weight ?? 0) - (b.weight ?? 0)), [nodes]);
  const visible = sorted.filter((n) => matchesSearch(n, query) && (!onlySelected || selected.has(n.uuid)));
  const missing = value.filter((uuid) => !nodes.some((n) => n.uuid === uuid));

  const groups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const n of sorted) {
      const key = n.group?.trim() || UNGROUPED;
      map.set(key, [...(map.get(key) ?? []), n.uuid]);
    }
    return [...map.entries()];
  }, [sorted]);

  const set = (uuids: Iterable<string>) => onChange([...new Set(uuids)]);
  const toggle = (uuid: string, on: boolean) => set(on ? [...value, uuid] : value.filter((v) => v !== uuid));
  const toggleGroup = (uuids: string[]) => {
    const all = uuids.every((u) => selected.has(u));
    set(all ? value.filter((v) => !uuids.includes(v)) : [...value, ...uuids]);
  };
  // Bulk actions apply to what the search shows.
  const shown = visible.map((n) => n.uuid);
  const allShown = shown.length > 0 && shown.every((u) => selected.has(u));

  return (
    <Flex direction="column" gap="3">
      <Flex gap="2" align="center" wrap="wrap">
        <TextField.Root className="min-w-[12rem] flex-1" value={query} placeholder={t("node_picker.search")} onChange={(e) => setQuery(e.target.value)} aria-label={t("node_picker.search")}>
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
        <Flex gap="1">
          <Button type="button" size="1" variant="soft" disabled={shown.length === 0} onClick={() => set(allShown ? value.filter((v) => !shown.includes(v)) : [...value, ...shown])}>
            {allShown ? t("common.deselect_all") : t("common.select_all")}
          </Button>
          <Button type="button" size="1" variant="soft" color="gray" disabled={shown.length === 0} onClick={() => set([...value.filter((v) => !shown.includes(v)), ...shown.filter((u) => !selected.has(u))])}>
            {t("node_picker.invert")}
          </Button>
          <Button type="button" size="1" variant="soft" color="gray" disabled={value.length === 0} onClick={() => onChange([])}>
            {t("node_picker.clear")}
          </Button>
        </Flex>
      </Flex>

      {groups.length > 1 && (
        <Flex gap="2" align="center" wrap="wrap">
          <Text size="1" color="gray">
            {t("node_picker.by_group")}
          </Text>
          {groups.map(([group, uuids]) => {
            const count = uuids.filter((u) => selected.has(u)).length;
            const state = count === 0 ? "none" : count === uuids.length ? "all" : "some";
            return (
              <button key={group} type="button" className="cursor-pointer" onClick={() => toggleGroup(uuids)} aria-pressed={state === "all"}>
                <Badge size="2" variant={state === "all" ? "solid" : state === "some" ? "soft" : "outline"} color={state === "none" ? "gray" : undefined}>
                  {group === UNGROUPED ? t("common.ungrouped") : group}
                  <span className="opacity-70">
                    {count}/{uuids.length}
                  </span>
                </Badge>
              </button>
            );
          })}
        </Flex>
      )}

      <div className="overflow-y-auto rounded-[var(--radius-3)] p-1" style={{ maxHeight: listHeight, boxShadow: "inset 0 0 0 1px var(--gray-a5)" }}>
        {visible.length === 0 ? (
          <Text as="p" size="2" color="gray" align="center" className="py-6">
            {t("node_picker.empty")}
          </Text>
        ) : (
          <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
            {visible.map((n) => {
              const on = selected.has(n.uuid);
              const online = !!live?.[n.uuid]?.online;
              return (
                <Text
                  as="label"
                  key={n.uuid}
                  size="2"
                  className="flex min-w-0 cursor-pointer items-center gap-2 rounded-[var(--radius-2)] px-2 py-1.5 hover:bg-[var(--gray-a3)]"
                  style={on ? { background: "var(--accent-a3)" } : undefined}
                >
                  <Checkbox checked={on} onCheckedChange={(v) => toggle(n.uuid, v === true)} />
                  <Flag flag={n.region} size="4" />
                  <span className="min-w-0 flex-1 truncate" title={n.name}>
                    {n.name}
                  </span>
                  {live && (
                    <span
                      aria-label={online ? t("node_admin.status_online") : t("node_admin.status_offline")}
                      title={online ? t("node_admin.status_online") : t("node_admin.status_offline")}
                      className="inline-block size-1.5 shrink-0 rounded-full"
                      style={{ background: online ? "var(--green-9)" : "var(--gray-7)" }}
                    />
                  )}
                  {n.group && (
                    <Text size="1" color="gray" className="max-w-[6rem] shrink-0 truncate">
                      {n.group}
                    </Text>
                  )}
                </Text>
              );
            })}
          </div>
        )}
      </div>

      <Flex justify="between" align="center" gap="2" wrap="wrap">
        <Text as="label" size="1" color="gray" className="flex cursor-pointer items-center gap-1.5">
          <Checkbox size="1" checked={onlySelected} onCheckedChange={(v) => setOnlySelected(v === true)} />
          {t("node_picker.only_selected")}
        </Text>
        {missing.length > 0 && (
          <Text size="1" color="amber">
            {t("node_picker.missing", { count: missing.length })}{" "}
            <button type="button" className="cursor-pointer underline" onClick={() => onChange(value.filter((v) => !missing.includes(v)))}>
              {t("node_picker.remove_missing")}
            </button>
          </Text>
        )}
      </Flex>
    </Flex>
  );
}
