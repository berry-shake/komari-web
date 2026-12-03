import { Badge, Button, Callout, Card, DropdownMenu, Flex, IconButton, Separator, Text } from "@radix-ui/themes";
import { CircleX, Ellipsis, Pencil, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DDNSNode, DDNSRecord } from "./api.ts";
import { formatFull, formatRelative } from "./format.ts";
import { sourceIssues } from "./status.ts";
import { StatusBadge } from "./StatusBar.tsx";

const mono = { fontFamily: "var(--code-font-family)" };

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
            {!node?.online && <span> {t("ddns.offline")}</span>}
          </span>
        );
      })}
    </>
  );
}

function Problem({ record, nodes }: { record: DDNSRecord; nodes: DDNSNode[] }) {
  const { t } = useTranslation();
  if (record.status === "error") {
    return (
      <Callout.Root size="1" color="red" variant="surface">
        <Callout.Icon>
          <CircleX size={14} />
        </Callout.Icon>
        <Callout.Text style={{ overflowWrap: "anywhere" }}>{record.last_error || record.last_detail}</Callout.Text>
      </Callout.Root>
    );
  }
  if (record.status !== "no_source") return null;
  const family = record.record_type === "AAAA" ? "IPv6" : "IPv4";
  const issues = sourceIssues(record, nodes);
  // The last check found no address, but a source can supply one now.
  const recovering = issues.length < record.source_node.length;
  const text = recovering
    ? t("ddns.no_source_recovering")
    : t("ddns.no_source_detail", {
        issues: issues.map((issue) => t(`ddns.issue_${issue.reason}`, { name: issue.name, family })).join(t("ddns.list_separator")),
      });
  return (
    <Callout.Root size="1" color="amber" variant="surface">
      <Callout.Icon>
        <TriangleAlert size={14} />
      </Callout.Icon>
      <Callout.Text>{text}</Callout.Text>
    </Callout.Root>
  );
}

function RecordCard({
  record,
  nodes,
  syncing,
  disabled,
  onSync,
  onEdit,
  onDelete,
  onShowLogs,
}: {
  record: DDNSRecord;
  nodes: DDNSNode[];
  syncing: boolean;
  disabled: boolean;
  onSync: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onShowLogs: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const changed = formatRelative(record.last_update_at, lang, Date.now(), t("ddns.just_now"));
  const checked = formatRelative(record.last_checked_at, lang, Date.now(), t("ddns.just_now"));
  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        <Flex direction={{ initial: "column", sm: "row" }} justify="between" align={{ initial: "start", sm: "start" }} gap="2">
          <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
            <Flex align="center" gap="2" wrap="wrap">
              <Text size="3" weight="bold" style={{ overflowWrap: "anywhere" }}>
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
              <StatusBadge status={record.status} onClick={onShowLogs} />
            </Flex>
            {record.comment && (
              <Text size="1" color="gray" style={{ overflowWrap: "anywhere" }}>
                {record.comment}
              </Text>
            )}
          </Flex>
          <Flex direction="column" align={{ initial: "start", sm: "end" }} style={{ minWidth: 0, maxWidth: "100%" }}>
            <Text size="3" weight="medium" style={{ ...mono, overflowWrap: "anywhere" }}>
              {record.last_ip || "—"}
            </Text>
            {record.source_node.length > 1 && record.last_ip && record.last_node && (
              <Text size="1" color="gray">
                {t("ddns.via_node", { name: record.last_node })}
              </Text>
            )}
          </Flex>
        </Flex>
        <Problem record={record} nodes={nodes} />
        {record.status === "pending" && (
          <Text size="1" color="gray">
            {t("ddns.pending_hint")}
          </Text>
        )}
        <Separator size="4" />
        <Flex justify="between" align="center" gap="2" wrap="wrap">
          <Flex wrap="wrap" align="center" className="gap-x-4 gap-y-1">
            <Text size="1" color="gray">
              {t("ddns.source_label")} <Sources record={record} nodes={nodes} />
            </Text>
            <Text size="1" color="gray">
              {record.proxied || record.ttl === 1 ? t("ddns.ttl_auto") : t("ddns.ttl_value", { value: record.ttl })}
            </Text>
            <Text size="1" color="gray" title={record.last_update_at ? formatFull(record.last_update_at, lang) : undefined}>
              {t("ddns.last_change_label", { time: changed ?? t("ddns.never") })}
            </Text>
            <Text size="1" color="gray" title={record.last_checked_at ? formatFull(record.last_checked_at, lang) : undefined}>
              {t("ddns.checked_label", { time: checked ?? t("ddns.never") })}
            </Text>
          </Flex>
          <Flex gap="3" align="center">
            <Button size="1" variant="ghost" disabled={disabled || syncing} onClick={onSync}>
              <RefreshCw size={13} className={syncing ? "animate-spin" : undefined} aria-hidden />
              {syncing ? t("ddns.syncing_short") : t("ddns.sync_record")}
            </Button>
            <Button size="1" variant="ghost" disabled={disabled} onClick={onEdit}>
              <Pencil size={13} aria-hidden />
              {t("ddns.edit")}
            </Button>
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
  return (
    <Flex direction="column" gap="3">
      {records.map((record) => (
        <RecordCard
          key={record.id}
          record={record}
          nodes={nodes}
          syncing={isSyncing(record.id)}
          disabled={disabled}
          onSync={() => onSync(record)}
          onEdit={() => onEdit(record)}
          onDelete={() => onDelete(record)}
          onShowLogs={() => onShowLogs(record)}
        />
      ))}
    </Flex>
  );
}
