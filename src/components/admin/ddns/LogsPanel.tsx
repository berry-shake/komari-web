import { useEffect, useRef, useState } from "react";
import { Badge, Box, Button, Callout, Flex, Select, Table, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ddnsApi, errorMessage, type DDNSLog, type DDNSRecord, type LogPage, type LogQuery } from "./api.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { formatFull, formatRelative } from "./format.ts";

const actions = ["create", "update", "skip", "error", "sync", "add", "edit", "delete", "notify"];
const emptyPage: LogPage = { logs: [], total: 0, page: 1, page_size: 20, total_pages: 1 };

function resultColor(log: DDNSLog) {
  if (!log.success) return "red" as const;
  if (log.action === "create" || log.action === "update") return "blue" as const;
  if (log.action === "skip") return "gray" as const;
  return "green" as const;
}

export function LogsPanel({
  records,
  revision,
  record,
  onRecordChange,
}: {
  records: DDNSRecord[];
  revision: number;
  record: string;
  onRecordChange: (record: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [action, setAction] = useState("");
  // The page belongs to the record filter, so choosing a record starts at page 1.
  const [paging, setPaging] = useState({ record, page: 1 });
  const page = paging.record === record ? paging.page : 1;
  const setPage = (next: number) => setPaging({ record, page: next });
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<LogPage>(emptyPage);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const shownQuery = useRef("");
  // Follow page refreshes on the first page; later pages stay put while read.
  const followKey = page === 1 ? revision : 0;

  useEffect(() => {
    const query: LogQuery = { record, action, page, pageSize };
    const key = JSON.stringify(query);
    // Background refreshes keep the current rows instead of flashing "loading".
    if (key !== shownQuery.current) setLoading(true);
    const controller = new AbortController();
    ddnsApi
      .logs(query, controller.signal)
      .then((result) => {
        shownQuery.current = key;
        setData(result);
        setError("");
        // The server clamps a page beyond the end, for example after logs were trimmed.
        if (result.page !== page) setPaging({ record, page: result.page });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [record, action, page, pageSize, followKey, reloadToken]);

  const clear = async () => {
    setClearing(true);
    try {
      await ddnsApi.clearLogs();
      toast.success(t("ddns.logs_cleared"));
      setConfirmClear(false);
      setPage(1);
      setReloadToken((v) => v + 1);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setClearing(false);
    }
  };

  const names = [...new Set(records.map((r) => r.record_name))];
  if (record && !names.includes(record)) names.push(record);
  const navDisabled = loading || !!error;
  return (
    <Flex direction="column" gap="3" pt="3">
      <Flex gap="3" align="center" wrap="wrap">
        <Select.Root value={record || "__all__"} onValueChange={(v) => onRecordChange(v === "__all__" ? "" : v)}>
          <Select.Trigger aria-label={t("ddns.filter_record")} />
          <Select.Content>
            <Select.Item value="__all__">{t("ddns.all_records")}</Select.Item>
            {names.map((name) => (
              <Select.Item key={name} value={name}>
                {name}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Select.Root
          value={action || "__all__"}
          onValueChange={(v) => {
            setAction(v === "__all__" ? "" : v);
            setPage(1);
          }}
        >
          <Select.Trigger aria-label={t("ddns.filter_action")} />
          <Select.Content>
            <Select.Item value="__all__">{t("ddns.all_actions")}</Select.Item>
            {actions.map((a) => (
              <Select.Item key={a} value={a}>
                {t(`ddns.action_${a}`)}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Text size="1" color="gray" className="min-w-0 flex-1">
          {t("ddns.log_limit")}
        </Text>
        <Button size="1" color="red" variant="soft" disabled={loading || !!error || data.total === 0} onClick={() => setConfirmClear(true)}>
          {t("ddns.clear_logs")}
        </Button>
      </Flex>
      {error && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>{t("ddns.logs_load_failed", { message: error })}</Callout.Text>
        </Callout.Root>
      )}
      <Box overflowX="auto">
        <Table.Root variant="surface" aria-busy={loading}>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell width="150px">{t("ddns.log_time")}</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{t("ddns.log_record")}</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell width="90px">{t("ddns.log_result")}</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{t("ddns.log_detail")}</Table.ColumnHeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {loading || error || data.logs.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={4}>
                  <Text size="2" color="gray">
                    {loading ? t("ddns.loading") : error ? "—" : t("ddns.no_logs")}
                  </Text>
                </Table.Cell>
              </Table.Row>
            ) : (
              data.logs.map((log) => (
                <Table.Row key={log.id}>
                  <Table.Cell>
                    <Text size="1" title={formatFull(log.time, i18n.language)} className="whitespace-nowrap">
                      {formatRelative(log.time, i18n.language, Date.now(), t("ddns.just_now"))}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    {log.record_name ? (
                      <Flex gap="2" align="center" wrap="wrap">
                        <Text size="2">{log.record_name}</Text>
                        {log.record_type && (
                          <Badge variant="surface" color="gray">
                            {log.record_type}
                          </Badge>
                        )}
                      </Flex>
                    ) : (
                      <Text size="2" color="gray">
                        {t("ddns.all_records")}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge variant="soft" color={resultColor(log)}>
                      {t(`ddns.action_${log.action}`, { defaultValue: log.action })}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell style={{ overflowWrap: "anywhere" }}>
                    <Text size="2">{log.detail}</Text>
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table.Root>
      </Box>
      <Flex justify="between" align="center" gap="3" wrap="wrap">
        <Flex align="center" gap="3" wrap="wrap">
          <Select.Root
            value={String(pageSize)}
            onValueChange={(v) => {
              setPageSize(Number(v));
              setPage(1);
            }}
          >
            <Select.Trigger aria-label={t("ddns.page_size")} />
            <Select.Content>
              {[20, 50, 100].map((count) => (
                <Select.Item key={count} value={String(count)}>
                  {t("ddns.rows_per_page", { count })}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Text size="2" color="gray" role="status" aria-live="polite">
            {loading ? t("ddns.loading") : error ? "—" : t("ddns.page_info", { total: data.total, page: data.page, pages: data.total_pages })}
          </Text>
        </Flex>
        <Flex gap="2">
          <Button size="1" variant="soft" disabled={navDisabled || data.page <= 1} onClick={() => setPage(1)}>
            {t("ddns.first_page")}
          </Button>
          <Button size="1" variant="soft" disabled={navDisabled || data.page <= 1} onClick={() => setPage(data.page - 1)}>
            {t("ddns.previous_page")}
          </Button>
          <Button size="1" variant="soft" disabled={navDisabled || data.page >= data.total_pages} onClick={() => setPage(data.page + 1)}>
            {t("ddns.next_page")}
          </Button>
          <Button size="1" variant="soft" disabled={navDisabled || data.page >= data.total_pages} onClick={() => setPage(data.total_pages)}>
            {t("ddns.last_page")}
          </Button>
        </Flex>
      </Flex>
      {confirmClear && (
        <ConfirmDialog
          title={t("ddns.clear_logs")}
          description={t("ddns.clear_logs_help")}
          confirmLabel={t("ddns.clear_logs")}
          pending={clearing}
          onConfirm={clear}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </Flex>
  );
}
