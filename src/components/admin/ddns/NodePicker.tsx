import { useState } from "react";
import { Badge, Box, Checkbox, Flex, IconButton, SegmentedControl, Text, TextField } from "@radix-ui/themes";
import { GripVertical, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { DDNSNode } from "./api.ts";
import { nodeAddress, usableAddress, type RecordType } from "./status.ts";

const mono = { fontFamily: "var(--code-font-family)" };

function Address({ node, type }: { node: DDNSNode; type: RecordType }) {
  const { t } = useTranslation();
  const ip = nodeAddress(node, type);
  const family = type === "AAAA" ? "IPv6" : "IPv4";
  if (!ip) return <>{t("ddns.no_family", { family })}</>;
  if (!usableAddress(ip, type)) return <span title={t("ddns.address_not_public")}>{t("ddns.address_private", { ip })}</span>;
  return <span title={ip}>{ip}</span>;
}

function SelectedSource({
  node,
  id,
  index,
  type,
  disabled,
  onRemove,
}: {
  node?: DDNSNode;
  id: string;
  index: number;
  type: RecordType;
  disabled: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const name = node?.name ?? t("ddns.deleted_node");
  const usable = !!node && usableAddress(nodeAddress(node, type), type);
  return (
    <Flex
      ref={setNodeRef}
      align="center"
      gap="2"
      px="2"
      py="1"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: "relative",
        zIndex: isDragging ? 1 : undefined,
        border: "1px solid var(--gray-a6)",
        borderRadius: "var(--radius-2)",
        background: "var(--color-panel-solid)",
        boxShadow: isDragging ? "var(--shadow-3)" : undefined,
      }}
    >
      <IconButton
        type="button"
        size="1"
        variant="ghost"
        color="gray"
        disabled={disabled}
        aria-label={t("ddns.reorder_source", { name })}
        style={{ cursor: disabled ? undefined : "grab", touchAction: "none" }}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={14} />
      </IconButton>
      <Badge variant="soft" color={index === 0 ? undefined : "gray"} className="shrink-0">
        {index === 0 ? t("ddns.source_primary") : t("ddns.source_backup", { n: index })}
      </Badge>
      <Text size="2" weight="medium" className="shrink-0 truncate" style={{ maxWidth: "40%" }}>
        {name}
      </Text>
      <Text size="1" color={usable ? "gray" : "amber"} className="min-w-0 flex-1 truncate" style={mono}>
        {node ? <Address node={node} type={type} /> : null}
      </Text>
      {node && (
        <Badge variant="soft" color={node.online ? "green" : "gray"} className="shrink-0">
          {node.online ? t("ddns.online") : t("ddns.offline")}
        </Badge>
      )}
      <IconButton
        type="button"
        size="1"
        variant="ghost"
        color="gray"
        disabled={disabled}
        aria-label={t("ddns.remove_source", { name })}
        onClick={onRemove}
      >
        <X size={13} />
      </IconButton>
    </Flex>
  );
}

export function NodePicker({
  nodes,
  type,
  value,
  onChange,
  disabled = false,
}: {
  nodes: DDNSNode[];
  type: RecordType;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const family = type === "AAAA" ? "IPv6" : "IPv4";
  const selected = new Set(value);
  const usable = (node: DDNSNode) => usableAddress(nodeAddress(node, type), type);
  const query = search.trim().toLowerCase();
  const visible = nodes.filter((node) => {
    if (filter === "usable" && !usable(node)) return false;
    if (filter === "selected" && !selected.has(node.uuid)) return false;
    return !query || [node.name, node.ipv4, node.ipv6].some((text) => text?.toLowerCase().includes(query));
  });
  const remove = (id: string) => onChange(value.filter((existing) => existing !== id));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onChange(arrayMove(value, value.indexOf(String(active.id)), value.indexOf(String(over.id))));
  };

  return (
    <Flex direction="column" gap="2">
      {value.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={value} strategy={verticalListSortingStrategy}>
            <Flex direction="column" gap="1" role="list" aria-label={t("ddns.source_order")}>
              {value.map((id, index) => (
                <div role="listitem" key={id}>
                  <SelectedSource
                    id={id}
                    index={index}
                    node={nodes.find((n) => n.uuid === id)}
                    type={type}
                    disabled={disabled}
                    onRemove={() => remove(id)}
                  />
                </div>
              ))}
            </Flex>
          </SortableContext>
        </DndContext>
      )}
      <Flex gap="2" wrap="wrap" align="center">
        <TextField.Root
          type="search"
          aria-label={t("ddns.node_search")}
          placeholder={t("ddns.node_search")}
          value={search}
          disabled={disabled}
          onChange={(event) => setSearch(event.target.value)}
          style={{ flex: "1 1 180px", minWidth: 0 }}
        >
          <TextField.Slot>
            <Search size={14} />
          </TextField.Slot>
        </TextField.Root>
        <SegmentedControl.Root value={filter} onValueChange={setFilter} size="1" disabled={disabled} aria-label={t("ddns.node_filter")}>
          <SegmentedControl.Item value="all">
            {t("ddns.nodes_all")} {nodes.length}
          </SegmentedControl.Item>
          <SegmentedControl.Item value="usable">
            {t("ddns.nodes_usable", { family })} {nodes.filter(usable).length}
          </SegmentedControl.Item>
          <SegmentedControl.Item value="selected">
            {t("ddns.nodes_selected")} {value.length}
          </SegmentedControl.Item>
        </SegmentedControl.Root>
      </Flex>
      <Box style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--gray-a6)", borderRadius: "var(--radius-2)", padding: 4 }}>
        {visible.length === 0 ? (
          <Text as="div" size="2" color="gray" className="p-3">
            {t("ddns.nodes_no_results")}
          </Text>
        ) : (
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {visible.map((node) => {
              const picked = selected.has(node.uuid);
              const selectable = usable(node) || picked;
              return (
                <Text
                  as="label"
                  size="2"
                  key={node.uuid}
                  className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--gray-a3)]"
                  style={{ opacity: selectable ? 1 : 0.55, cursor: selectable && !disabled ? "pointer" : "not-allowed" }}
                >
                  <Checkbox
                    checked={picked}
                    disabled={disabled || !selectable}
                    aria-label={node.name}
                    onCheckedChange={(checked) =>
                      checked ? onChange(picked ? value : [...value, node.uuid]) : remove(node.uuid)
                    }
                  />
                  <span
                    aria-hidden
                    className="inline-block size-[7px] shrink-0 rounded-full"
                    style={{ background: node.online ? "var(--green-9)" : "var(--gray-8)" }}
                  />
                  <span className="shrink-0 truncate" style={{ maxWidth: "55%" }} title={node.online ? t("ddns.online") : t("ddns.offline")}>
                    {node.name}
                  </span>
                  <Text size="1" color="gray" className="min-w-0 flex-1 truncate text-right" style={mono}>
                    <Address node={node} type={type} />
                  </Text>
                </Text>
              );
            })}
          </div>
        )}
      </Box>
    </Flex>
  );
}
