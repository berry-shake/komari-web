import type { CSSProperties, ReactNode } from "react";
import { Badge, Button, Card, DropdownMenu, Flex, IconButton, Table, Text, Tooltip } from "@radix-ui/themes";
import { CircleX, Clock, Ellipsis, Pencil, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { DDNSNode, DDNSRecord } from "./api.ts";
import { formatFull, formatRelative } from "./format.ts";
import { sourceIssues } from "./status.ts";
import { StatusBadge } from "./StatusBar.tsx";

const mono = { fontFamily: "var(--code-font-family)" };

type Problem = { tone: "red" | "amber" | "gray"; text: string };

type RowProps = {
  record: DDNSRecord;
  nodes: DDNSNode[];
  syncing: boolean;
  disabled: boolean;
  onSync: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onShowLogs: () => void;
};

function Sources({ record, nodes }: { record: DDNSRecord; nodes: DDNSNode[] }) {
  const { t } = useTranslation();
  return (
    <>
      {record.source_node.map((id, i) => {
        const node = nodes.find((n) => n.uuid === id);
        const current = record.source_node.length > 1 && node?.name === record.last_node;
        return (
          <span key={id} className="whitespace-nowrap">
            {i > 0 && <span style={{ color: "var(--gray-8)" }}> → </span>}
            <span
              aria-hidden
              className="mr-1 inline-block size-[7px] rounded-full align-middle"
              style={{ background: node?.online ? "var(--green-9)" : "var(--gray-8)" }}
            />
            <span style={{ color: "var(--gray-12)", fontWeight: current ? 600 : undefined }}>
              {node?.name ?? t("ddns.deleted_node")}
            </span>
            {node && !node.online && <span> {t("ddns.offline")}</span>}
          </span>
        );
      })}
    </>
  );
}

/** What the record needs the administrator to know, if anything. */
function problemOf(record: DDNSRecord, nodes: DDNSNode[], t: TFunction): Problem | null {
  if (record.status === "error") return { tone: "red", text: record.last_error || record.last_detail };
  if (record.status === "pending") return { tone: "gray", text: t("ddns.pending_hint") };
  if (record.status !== "no_source") return null;
  const family = record.record_type === "AAAA" ? "IPv6" : "IPv4";
  const issues = sourceIssues(record, nodes);
  // The last check found no address, but a source can supply one now.
  if (issues.length < record.source_node.length) return { tone: "amber", text: t("ddns.no_source_recovering") };
  return {
    tone: "amber",
    text: t("ddns.no_source_detail", {
      issues: issues.map((issue) => t(`ddns.issue_${issue.reason}`, { name: issue.name, family })).join(t("ddns.list_separator")),
    }),
  };
}

const problemIcons = { red: CircleX, amber: TriangleAlert, gray: Clock };

function ProblemLine({ problem }: { problem: Problem }) {
  const Icon = problemIcons[problem.tone];
  return (
    <Flex gap="1" align="start">
      <Text size="1" color={problem.tone} className="mt-[2px] shrink-0">
        <Icon size={13} aria-hidden />
      </Text>
      <Text size="1" color={problem.tone} style={{ overflowWrap: "anywhere" }}>
        {problem.text}
      </Text>
    </Flex>
  );
}

function useRecordTimes(record: DDNSRecord) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const now = Date.now();
  const time = (value: string | null) => ({
    text: formatRelative(value, lang, now, t("ddns.just_now")) ?? t("ddns.never"),
    title: value ? formatFull(value, lang) : undefined,
  });
  return { changed: time(record.last_update_at), checked: time(record.last_checked_at) };
}

function RecordActions({
  syncing,
  disabled,
  onSync,
  onEdit,
  onDelete,
  onShowLogs,
  compact = false,
}: Omit<RowProps, "record" | "nodes"> & { compact?: boolean }) {
  const { t } = useTranslation();
  const syncLabel = syncing ? t("ddns.syncing_short") : t("ddns.sync_record");
  return (
    <Flex gap="3" align="center" justify="end" className="whitespace-nowrap">
      {compact ? (
        <>
          <Tooltip content={syncLabel}>
            <IconButton size="1" variant="ghost" disabled={disabled || syncing} onClick={onSync} aria-label={syncLabel}>
              <RefreshCw size={14} className={syncing ? "animate-spin" : undefined} />
            </IconButton>
          </Tooltip>
          <Tooltip content={t("ddns.edit")}>
            <IconButton size="1" variant="ghost" disabled={disabled} onClick={onEdit} aria-label={t("ddns.edit")}>
              <Pencil size={14} />
            </IconButton>
          </Tooltip>
        </>
      ) : (
        <>
          <Button size="1" variant="ghost" disabled={disabled || syncing} onClick={onSync}>
            <RefreshCw size={13} className={syncing ? "animate-spin" : undefined} aria-hidden />
            {syncLabel}
          </Button>
          <Button size="1" variant="ghost" disabled={disabled} onClick={onEdit}>
            <Pencil size={13} aria-hidden />
            {t("ddns.edit")}
          </Button>
        </>
      )}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <IconButton size="1" variant="ghost" color="gray" aria-label={t("ddns.more_actions")}>
            <Ellipsis size={15} />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item onSelect={onShowLogs}>{t("ddns.show_record_logs")}</DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item color="red" disabled={disabled} onSelect={onDelete}>
            {t("ddns.delete")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </Flex>
  );
}

function RecordName({ record, ttl = false }: { record: DDNSRecord; ttl?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <Text size="2" weight="bold" style={{ overflowWrap: "anywhere" }}>
        {record.record_name}
      </Text>
      <Badge variant="surface" color="gray">
        {record.record_type}
      </Badge>
      {record.proxied && (
        <Badge variant="soft" color="orange">
          {t("ddns.proxied_badge")}
        </Badge>
      )}
      {ttl && (
        <Text size="1" color="gray" className="whitespace-nowrap">
          {record.proxied || record.ttl === 1 ? t("ddns.ttl_auto") : t("ddns.ttl_value", { value: record.ttl })}
        </Text>
      )}
    </>
  );
}

/** An address that may wrap only after the colons of an IPv6 address. */
function Address({ ip }: { ip: string }) {
  if (!ip) return <>—</>;
  return (
    <>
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
    </>
  );
}

// The actions column stays in view if a long name or address still makes the
// table scroll sideways.
// Rows are tinted with a translucent colour (the header), so the opaque cell
// repeats the row's tint over the panel colour.
const rowTint = "var(--table-row-background-color, transparent)";
const stickyEnd: CSSProperties = {
  position: "sticky",
  right: 0,
  background: `linear-gradient(${rowTint}, ${rowTint}), var(--color-panel-solid)`,
};

const COLUMNS = 6;

/** One table row per record, plus a row under it when there is something to explain. */
function RecordRows(props: RowProps) {
  const { record, nodes, onShowLogs } = props;
  const { t } = useTranslation();
  const problem = problemOf(record, nodes, t);
  const { changed, checked } = useRecordTimes(record);
  // Without the divider the explanation row reads as part of the record.
  const cell: CSSProperties | undefined = problem ? { boxShadow: "none" } : undefined;
  return (
    <>
      <Table.Row align="center">
        <Table.Cell style={cell}>
          <Flex align="center" gap="2" wrap="wrap">
            <RecordName record={record} ttl />
          </Flex>
          {record.comment && (
            <Text as="div" size="1" color="gray" style={{ overflowWrap: "anywhere" }}>
              {record.comment}
            </Text>
          )}
        </Table.Cell>
        <Table.Cell style={cell}>
          <StatusBadge status={record.status} onClick={onShowLogs} />
        </Table.Cell>
        <Table.Cell style={cell}>
          <Text size="2" style={mono}>
            <Address ip={record.last_ip} />
          </Text>
        </Table.Cell>
        <Table.Cell style={cell}>
          <Text size="2">
            <Sources record={record} nodes={nodes} />
          </Text>
        </Table.Cell>
        <Table.Cell style={cell}>
          <Text as="div" size="1" color="gray" className="whitespace-nowrap" title={changed.title}>
            {t("ddns.last_change_label", { time: changed.text })}
          </Text>
          <Text as="div" size="1" color="gray" className="whitespace-nowrap" title={checked.title}>
            {t("ddns.checked_label", { time: checked.text })}
          </Text>
        </Table.Cell>
        <Table.Cell style={{ ...cell, ...stickyEnd }}>
          <RecordActions {...props} compact />
        </Table.Cell>
      </Table.Row>
      {problem && (
        <Table.Row>
          {/* height: auto drops the table's minimum row height for this one-line row. */}
          <Table.Cell colSpan={COLUMNS} style={{ paddingTop: 0, height: "auto" }}>
            <ProblemLine problem={problem} />
          </Table.Cell>
        </Table.Row>
      )}
    </>
  );
}

function RecordTable({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    // Radix clips the table with overflow: hidden, which would make the table
    // itself the sticky actions column's scroll container; clip keeps the
    // rounded corners without that.
    <Table.Root variant="surface" className="[&_.rt-TableRootTable]:overflow-clip!">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeaderCell>{t("ddns.column_record")}</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>{t("ddns.column_status")}</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>{t("ddns.column_ip")}</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>{t("ddns.column_source")}</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>{t("ddns.column_time")}</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell style={stickyEnd}>
            <span className="sr-only">{t("ddns.column_actions")}</span>
          </Table.ColumnHeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>{children}</Table.Body>
    </Table.Root>
  );
}

/** The narrow-screen layout: a compact card per record. */
function RecordCard(props: RowProps) {
  const { record, nodes, onShowLogs } = props;
  const { t } = useTranslation();
  const problem = problemOf(record, nodes, t);
  const { changed, checked } = useRecordTimes(record);
  const via = record.source_node.length > 1 && record.last_ip && record.last_node;
  return (
    <Card size="1">
      <Flex direction="column" gap="2">
        <Flex justify="between" align="center" gap="2" wrap="wrap">
          <Flex align="center" gap="2" wrap="wrap" style={{ minWidth: 0 }}>
            <RecordName record={record} />
            <StatusBadge status={record.status} onClick={onShowLogs} />
          </Flex>
          <Flex align="baseline" gap="2" wrap="wrap" style={{ minWidth: 0 }}>
            <Text size="2" weight="medium" style={{ ...mono, overflowWrap: "anywhere" }}>
              {record.last_ip || "—"}
            </Text>
            {via && (
              <Text size="1" color="gray">
                {t("ddns.via_node", { name: record.last_node })}
              </Text>
            )}
          </Flex>
        </Flex>
        {record.comment && (
          <Text size="1" color="gray" style={{ overflowWrap: "anywhere" }}>
            {record.comment}
          </Text>
        )}
        {problem && <ProblemLine problem={problem} />}
        <Flex justify="between" align="center" gap="2" wrap="wrap">
          <Flex wrap="wrap" align="center" className="gap-x-3 gap-y-1">
            <Text size="1" color="gray">
              {t("ddns.source_label")} <Sources record={record} nodes={nodes} />
            </Text>
            <Text size="1" color="gray">
              {record.proxied || record.ttl === 1 ? t("ddns.ttl_auto") : t("ddns.ttl_value", { value: record.ttl })}
            </Text>
            <Text size="1" color="gray" title={changed.title}>
              {t("ddns.last_change_label", { time: changed.text })}
            </Text>
            <Text size="1" color="gray" title={checked.title}>
              {t("ddns.checked_label", { time: checked.text })}
            </Text>
          </Flex>
          <RecordActions {...props} />
        </Flex>
      </Flex>
    </Card>
  );
}

export function RecordList({
  records,
  nodes,
  isSyncing,
  disabled,
  onAdd,
  onSync,
  onEdit,
  onDelete,
  onShowLogs,
}: {
  records: DDNSRecord[];
  nodes: DDNSNode[];
  isSyncing: (id: string) => boolean;
  disabled: boolean;
  onAdd: () => void;
  onSync: (record: DDNSRecord) => void;
  onEdit: (record: DDNSRecord) => void;
  onDelete: (record: DDNSRecord) => void;
  onShowLogs: (record: DDNSRecord) => void;
}) {
  const { t } = useTranslation();
  if (records.length === 0) {
    return (
      <Card size="3">
        <Flex direction="column" align="center" gap="2" py="4">
          <Text weight="bold">{t("ddns.empty_title")}</Text>
          <Text size="2" color="gray" align="center">
            {t("ddns.empty_hint")}
          </Text>
          <Button mt="2" onClick={onAdd}>
            <Plus size={15} aria-hidden />
            {t("ddns.add")}
          </Button>
        </Flex>
      </Card>
    );
  }
  const rowProps = (record: DDNSRecord): RowProps => ({
    record,
    nodes,
    syncing: isSyncing(record.id),
    disabled,
    onSync: () => onSync(record),
    onEdit: () => onEdit(record),
    onDelete: () => onDelete(record),
    onShowLogs: () => onShowLogs(record),
  });
  // A table when the content area fits it (about 950px), compact cards
  // otherwise. The
  // sidebar takes part of the window, so this follows the content width rather
  // than the window. Both render and CSS shows one, avoiding a layout flash.
  return (
    <div className="@container">
      <div className="hidden @min-[60rem]:block">
        <RecordTable>
          {records.map((record) => (
            <RecordRows key={record.id} {...rowProps(record)} />
          ))}
        </RecordTable>
      </div>
      <div className="@min-[60rem]:hidden">
        <Flex direction="column" gap="2">
          {records.map((record) => (
            <RecordCard key={record.id} {...rowProps(record)} />
          ))}
        </Flex>
      </div>
    </div>
  );
}
