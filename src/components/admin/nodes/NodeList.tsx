import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Badge, Card, Checkbox, Flex, IconButton, Table, Text, Tooltip } from "@radix-ui/themes";
import { CalendarPlus, CircleDollarSign, Download, Folder, GripVertical, Pencil, Terminal, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Flag from "@/components/Flag";
import { toDateInputValue } from "@/utils/dateInput";
import { computeRenewalDate, formatRenewalExpiry, isRenewalDue } from "@/utils/renewal";
import { errorMessage, nodeApi, type Node } from "./api.ts";
import type { EditorTab } from "./NodeEditor.tsx";
import { compareVersions, cycleKey, expiryOf, parseTags, priceMode } from "./model.ts";
import { TagList } from "./TagInput.tsx";
import type { LiveMap } from "./useLiveStatus.ts";

const mono = { fontFamily: "var(--code-font-family)" };

export type NodeActions = {
  onEdit: (node: Node, tab?: EditorTab) => void;
  onInstall: (node: Node) => void;
  onDetail: (node: Node) => void;
  onDelete: (node: Node) => void;
  onChanged: () => void;
};

type RowProps = NodeActions & {
  node: Node;
  live: LiveMap | null;
  latestVersion: string;
  selected: boolean;
  onSelect: (checked: boolean) => void;
  sortable: boolean;
};

type Connection = "online" | "offline" | "new" | "unknown";

/** "new": the agent has never reported (no version), so it still needs installing. */
function connectionOf(node: Node, live: LiveMap | null): Connection {
  if (live?.[node.uuid]?.online) return "online";
  if (!node.version) return "new";
  return live ? "offline" : "unknown";
}

function copy(text: string, t: (key: string) => string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(t("copy_success")),
    () => toast.error(t("node_admin.copy_failed")),
  );
}

// ——— Cells ———

function DragHandle({ enabled, attributes, listeners }: { enabled: boolean; attributes: DraggableAttributes; listeners: DraggableSyntheticListeners }) {
  const { t } = useTranslation();
  const label = enabled ? t("node_admin.drag") : t("node_admin.drag_disabled");
  return (
    <Tooltip content={label}>
      <button
        type="button"
        className={`flex size-6 items-center justify-center rounded ${enabled ? "cursor-grab touch-none hover:bg-[var(--gray-a3)] active:cursor-grabbing" : "cursor-not-allowed opacity-40"}`}
        aria-label={label}
        disabled={!enabled}
        {...(enabled ? { ...attributes, ...listeners } : {})}
      >
        <GripVertical size={15} color="var(--gray-9)" aria-hidden />
      </button>
    </Tooltip>
  );
}

const DOT = { online: "var(--green-9)", offline: "var(--red-9)", new: "var(--gray-8)", unknown: "var(--gray-6)" };

function StatusDot({ state }: { state: Connection }) {
  const { t } = useTranslation();
  const label = t(`node_admin.status_${state}`);
  return (
    <Tooltip content={label}>
      <span role="img" aria-label={label} className="inline-block size-2 shrink-0 rounded-full" style={{ background: DOT[state] }} />
    </Tooltip>
  );
}

function NodeName({ node, live, onDetail }: { node: Node; live: LiveMap | null; onDetail: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5">
      <span className="flex items-center gap-1.5">
        <StatusDot state={connectionOf(node, live)} />
        {/* The flag brings its own margin; cancel it so it centres on the name. */}
        <span className="-m-2 inline-flex">
          <Flag flag={node.region} size="5" />
        </span>
      </span>
      <Flex align="center" gap="2" wrap="wrap" className="min-w-0">
        <button type="button" onClick={onDetail} className="min-w-0 cursor-pointer text-left hover:underline" title={t("node_admin.show_detail")}>
          <Text size="2" weight="bold" style={{ overflowWrap: "anywhere" }}>
            {node.name}
          </Text>
        </button>
        {node.hidden && (
          <Tooltip content={t("node_admin.hidden_hint")}>
            <Badge size="1" color="gray" variant="surface">
              {t("node_admin.hidden_badge")}
            </Badge>
          </Tooltip>
        )}
      </Flex>
      {node.remark && (
        <Text size="1" color="gray" className="col-start-2 truncate" title={node.remark}>
          {node.remark}
        </Text>
      )}
    </div>
  );
}

/** The agent version; one older than most nodes run is marked. */
function Version({ node, latest }: { node: Node; latest: string }) {
  const { t } = useTranslation();
  if (!node.version) return <Text color="gray">—</Text>;
  const outdated = !!latest && compareVersions(node.version, latest) < 0;
  const text = (
    <Text size="2" color={outdated ? "amber" : undefined} weight={outdated ? "medium" : undefined} className="whitespace-nowrap">
      {node.version}
    </Text>
  );
  return outdated ? <Tooltip content={t("node_admin.version_outdated", { version: latest })}>{text}</Tooltip> : text;
}

/** The group first, then the tags. */
function GroupAndTags({ node }: { node: Node }) {
  const tags = parseTags(node.tags);
  if (!node.group && tags.length === 0) return <Text color="gray">—</Text>;
  return (
    <Flex gap="1" wrap="wrap" align="center">
      {node.group && (
        <Badge size="1" color="gray" variant="outline" className="gap-1">
          <Folder size={11} aria-hidden />
          {node.group}
        </Badge>
      )}
      <TagList tags={tags} />
    </Flex>
  );
}

/** An address in full, which may wrap only after the colons of an IPv6 address; click to copy. */
function Address({ ip }: { ip: string }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="cursor-copy text-left hover:underline" title={t("node_admin.click_to_copy")} onClick={() => copy(ip, t)}>
      <Text size="1" style={mono}>
        {ip.split(":").map((part, i) => (
          <span key={i}>
            {i > 0 && (
              <>
                :<wbr />
              </>
            )}
            {part}
          </span>
        ))}
      </Text>
    </button>
  );
}

function Addresses({ node, inline = false }: { node: Node; inline?: boolean }) {
  if (!node.ipv4 && !node.ipv6) return inline ? null : <Text color="gray">—</Text>;
  return (
    <Flex direction={inline ? "row" : "column"} wrap="wrap" align="start" className={inline ? "gap-x-3 gap-y-1" : "gap-1"}>
      {node.ipv4 && <Address ip={node.ipv4} />}
      {node.ipv6 && <Address ip={node.ipv6} />}
    </Flex>
  );
}

function RenewButton({ node, onChanged }: { node: Node; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  // Hide the button for the old expiry while the refreshed list loads.
  const [submitted, setSubmitted] = useState<string | null>(null);
  const next = computeRenewalDate(new Date(node.expired_at), node.billing_cycle);
  const stamp = next ? formatRenewalExpiry(next, node.expired_at) : null;
  if (!isRenewalDue(node.expired_at) || submitted === node.expired_at) return null;

  const renew = async () => {
    if (inFlight.current || !next || !stamp) return;
    if (!isRenewalDue(node.expired_at)) return onChanged();
    inFlight.current = true;
    setPending(true);
    try {
      await nodeApi.edit(node.uuid, { expired_at: stamp });
      setSubmitted(node.expired_at);
      onChanged();
      toast.success(t("admin.nodeTable.renewSuccess", { name: node.name, date: next.toLocaleDateString(i18n.language) }));
    } catch (e) {
      toast.error(t("admin.nodeTable.renewFailed"), { description: errorMessage(e) });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };
  const label = t("admin.nodeTable.renew");
  const hint = stamp ? t("node_admin.renew_hint", { date: next!.toLocaleDateString(i18n.language) }) : t("admin.nodeTable.renewUnavailable");
  return (
    <Tooltip
      content={
        <>
          {label}
          <br />
          {hint}
        </>
      }
    >
      {/* The span keeps the tooltip working while the button is disabled. */}
      <span className="inline-flex">
        <IconButton size="1" variant="ghost" loading={pending} disabled={!stamp} onClick={renew} aria-label={label}>
          <CalendarPlus size={15} />
        </IconButton>
      </span>
    </Tooltip>
  );
}

/** Price and cycle, then how long until the node expires. */
function Billing({ node, inline = false }: { node: Node; inline?: boolean }) {
  const { t } = useTranslation();
  const mode = priceMode(node.price);
  const expiry = expiryOf(node.expired_at);
  const cycle = cycleKey(node.billing_cycle);
  const cycleText =
    cycle === "none" ? "" : cycle === "custom" ? t("node_admin.every_days", { count: node.billing_cycle }) : t(`common.${cycle}`);
  const amount = `${node.currency ?? ""}${node.price}`;
  const price = mode === "paid" ? (cycleText ? `${amount} / ${cycleText}` : amount) : mode === "free" ? t("common.free") : null;
  if (!price && expiry.kind === "none") return inline ? null : <Text color="gray">—</Text>;
  const date = toDateInputValue(node.expired_at);
  let due: ReactNode = null;
  if (expiry.kind === "expired") {
    due = (
      <Badge color="red" variant="soft" title={date}>
        {t("node_admin.expired_days", { count: expiry.days })}
      </Badge>
    );
  } else if (expiry.kind === "due" && expiry.days > 365) {
    // Hundreds of days left reads better as the date.
    due = (
      <Text size="1" color="gray" className="whitespace-nowrap">
        {t("node_admin.expires_on", { date })}
      </Text>
    );
  } else if (expiry.kind === "due") {
    due = (
      <Badge color={expiry.tone} variant="soft" title={date}>
        {t("common.expired_in", { days: expiry.days })}
      </Badge>
    );
  } else if (expiry.kind === "long") {
    due = (
      <Badge color="gray" variant="soft">
        {t("common.long_term")}
      </Badge>
    );
  }
  return (
    <Flex direction={inline ? "row" : "column"} gap="1" align={inline ? "center" : "start"} wrap="wrap">
      {price && (
        <Text size="2" className="whitespace-nowrap">
          {price}
        </Text>
      )}
      {due}
    </Flex>
  );
}

function ActionIcon({ label, color, onClick, children }: { label: string; color?: "red"; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip content={label}>
      <IconButton size="1" variant="ghost" color={color} onClick={onClick} aria-label={label}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

/** As before the redesign: install, terminal, edit, billing, delete, and renew while it is due. */
function RowActions({ node, onEdit, onInstall, onDelete, onChanged }: NodeActions & { node: Node }) {
  const { t } = useTranslation();
  // Left-aligned so the renew icon, shown on some rows only, does not shift the others.
  return (
    <Flex gap="2" align="center" className="whitespace-nowrap">
      <ActionIcon label={t("admin.nodeTable.installCommand")} onClick={() => onInstall(node)}>
        <Download size={15} />
      </ActionIcon>
      <ActionIcon label={t("node_admin.terminal")} onClick={() => window.open(`/terminal?uuid=${node.uuid}`, "_blank")}>
        <Terminal size={15} />
      </ActionIcon>
      <ActionIcon label={t("node_admin.edit")} onClick={() => onEdit(node)}>
        <Pencil size={15} />
      </ActionIcon>
      <ActionIcon label={t("node_admin.edit_billing")} onClick={() => onEdit(node, "billing")}>
        <CircleDollarSign size={15} />
      </ActionIcon>
      <ActionIcon label={t("delete")} color="red" onClick={() => onDelete(node)}>
        <Trash2 size={15} />
      </ActionIcon>
      <RenewButton node={node} onChanged={onChanged} />
    </Flex>
  );
}

function useSortableItem(id: string, sortable: boolean) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !sortable });
  // Only the dragged item is lifted above its neighbours.
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: "relative", zIndex: 2, opacity: 0.85 } : {}),
  };
  return { attributes, listeners, setNodeRef, style };
}

function TableRow(props: RowProps) {
  const { node, live, selected, onSelect, sortable } = props;
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, style } = useSortableItem(node.uuid, sortable);
  return (
    <Table.Row ref={setNodeRef} style={style} align="center">
      <Table.Cell>
        <Flex align="center" gap="1">
          <DragHandle enabled={sortable} attributes={attributes} listeners={listeners} />
          <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={t("node_admin.select_node", { name: node.name })} />
        </Flex>
      </Table.Cell>
      {/* Long IPv6 addresses wrap at their colons before names break. */}
      <Table.Cell style={{ minWidth: 180, maxWidth: 240 }}>
        <NodeName node={node} live={live} onDetail={() => props.onDetail(node)} />
      </Table.Cell>
      <Table.Cell>
        <Version node={node} latest={props.latestVersion} />
      </Table.Cell>
      <Table.Cell style={{ maxWidth: 300 }}>
        <Addresses node={node} />
      </Table.Cell>
      <Table.Cell style={{ maxWidth: 190 }}>
        <GroupAndTags node={node} />
      </Table.Cell>
      <Table.Cell>
        <Billing node={node} />
      </Table.Cell>
      <Table.Cell>
        <RowActions {...props} />
      </Table.Cell>
    </Table.Row>
  );
}

function NodeCard(props: RowProps) {
  const { node, live, selected, onSelect, sortable } = props;
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, style } = useSortableItem(node.uuid, sortable);
  const tags = parseTags(node.tags);
  return (
    <Card size="1" ref={setNodeRef} style={style}>
      <Flex gap="2" align="start">
        <Flex align="center" gap="1" className="shrink-0">
          <DragHandle enabled={sortable} attributes={attributes} listeners={listeners} />
          <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={t("node_admin.select_node", { name: node.name })} />
        </Flex>
        <Flex direction="column" gap="2" className="min-w-0 flex-1">
          <NodeName node={node} live={live} onDetail={() => props.onDetail(node)} />
          <Flex gap="3" align="start" wrap="wrap">
            {node.version && <Version node={node} latest={props.latestVersion} />}
            <Addresses node={node} inline />
          </Flex>
          {(node.group || tags.length > 0 || node.price !== 0 || expiryOf(node.expired_at).kind !== "none") && (
            <Flex gap="2" align="center" wrap="wrap">
              <Billing node={node} inline />
              {(node.group || tags.length > 0) && <GroupAndTags node={node} />}
            </Flex>
          )}
          <Flex justify="end">
            <RowActions {...props} />
          </Flex>
        </Flex>
      </Flex>
    </Card>
  );
}

function Sortable({ ids, onMove, children }: { ids: string[]; onMove: (from: string, to: string) => void; children: ReactNode }) {
  const sensors = useSensors(
    // A short move starts a drag, so a click on the handle stays a click.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On touch screens, press and hold so the page still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const end = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

export function NodeList({
  nodes,
  live,
  selected,
  onSelect,
  onSelectAll,
  sortable,
  onMove,
  latestVersion,
  ...actions
}: NodeActions & {
  nodes: Node[];
  live: LiveMap | null;
  latestVersion: string;
  selected: Set<string>;
  onSelect: (uuid: string, checked: boolean) => void;
  onSelectAll: (checked: boolean) => void;
  sortable: boolean;
  onMove: (from: string, to: string) => void;
}) {
  const { t } = useTranslation();
  const ids = nodes.map((node) => node.uuid);
  const picked = nodes.filter((node) => selected.has(node.uuid)).length;
  const all = picked > 0 && picked === nodes.length ? true : picked > 0 ? "indeterminate" : false;
  const rowProps = (node: Node): RowProps => ({
    ...actions,
    node,
    live,
    latestVersion,
    selected: selected.has(node.uuid),
    onSelect: (checked) => onSelect(node.uuid, checked),
    sortable,
  });
  // A table when the content area fits it, cards otherwise. This follows the
  // content width (the sidebar takes part of the window). Both render and CSS
  // shows one, avoiding a layout flash; each has its own drag context.
  return (
    <div className="@container">
      <div className="hidden @min-[60rem]:block">
        <Sortable ids={ids} onMove={onMove}>
          {/* Long addresses are shortened and names and tags wrap, so the table
              fits the width it is shown at without scrolling sideways. */}
          <Table.Root variant="surface" size="1">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell width="64px">
                  <Flex justify="end">
                    <Checkbox checked={all} onCheckedChange={(v) => onSelectAll(v === true)} aria-label={t("node_admin.select_all")} />
                  </Flex>
                </Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("node_admin.column_node")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("node_admin.column_version")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("node_admin.column_ip")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("node_admin.column_group_tags")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("node_admin.column_billing")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>
                  <span className="sr-only">{t("node_admin.column_actions")}</span>
                </Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {nodes.map((node) => (
                <TableRow key={node.uuid} {...rowProps(node)} />
              ))}
            </Table.Body>
          </Table.Root>
        </Sortable>
      </div>
      <div className="@min-[60rem]:hidden">
        <Flex direction="column" gap="2">
          <Flex align="center" gap="2" px="3">
            <Checkbox checked={all} onCheckedChange={(v) => onSelectAll(v === true)} aria-label={t("node_admin.select_all")} />
            <Text size="1" color="gray">
              {t("node_admin.select_all")}
            </Text>
          </Flex>
          <Sortable ids={ids} onMove={onMove}>
            {nodes.map((node) => (
              <NodeCard key={node.uuid} {...rowProps(node)} />
            ))}
          </Sortable>
        </Flex>
      </div>
    </div>
  );
}
