import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Box, Button, Callout, Flex, Tabs, Text } from "@radix-ui/themes";
import { Plus, RefreshCw, Settings } from "lucide-react";
import { ddnsApi, errorMessage, type DDNSRecord, type SyncResult } from "@/components/admin/ddns/api.ts";
import { ConfirmDialog } from "@/components/admin/ddns/ConfirmDialog.tsx";
import { LogsPanel } from "@/components/admin/ddns/LogsPanel.tsx";
import { RecordEditor, type SavedRecord } from "@/components/admin/ddns/RecordEditor.tsx";
import { RecordList } from "@/components/admin/ddns/RecordList.tsx";
import { SettingsDialog } from "@/components/admin/ddns/SettingsDialog.tsx";
import { StatusBar } from "@/components/admin/ddns/StatusBar.tsx";
import { useDDNS, usePending } from "@/components/admin/ddns/useDDNS.ts";

export default function DDNSPage() {
  const { t } = useTranslation();
  const { settings, records, nodes, error, revision, reload, replaceRecord } = useDDNS();
  const { run, isPending } = usePending();
  const [tab, setTab] = useState("records");
  const [logRecord, setLogRecord] = useState("");
  const [editor, setEditor] = useState<{ record: DDNSRecord | null } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [removing, setRemoving] = useState<DDNSRecord | null>(null);

  const announce = (name: string, result: SyncResult) => {
    const message = t("ddns.record_result", { name, detail: result.detail });
    if (result.error) toast.error(message);
    else toast.success(message);
  };

  const syncAll = () =>
    run("sync", async () => {
      try {
        const report = await ddnsApi.syncAll();
        await reload();
        const message = t("ddns.sync_result", { changed: report.changed, skipped: report.skipped, errors: report.errors });
        if (report.errors > 0) toast.error(message);
        else toast.success(message);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const syncOne = (record: DDNSRecord) =>
    run(`sync:${record.id}`, async () => {
      try {
        const { record: updated, result } = await ddnsApi.syncRecord(record.id);
        replaceRecord(updated);
        announce(record.record_name, result);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const saved = ({ record, result, syncError, created }: SavedRecord) => {
    setEditor(null);
    if (syncError) toast.warning(t("ddns.saved_sync_failed", { message: syncError }));
    else if (result) announce(record.record_name, result);
    else toast.success(created ? t("ddns.record_added") : t("ddns.saved"));
    void reload();
  };

  const remove = (record: DDNSRecord) =>
    run(`delete:${record.id}`, async () => {
      try {
        await ddnsApi.deleteRecord(record.id);
        toast.success(t("ddns.record_deleted", { name: record.record_name }));
        setRemoving(null);
        await reload();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const header = (
    <Flex justify="between" align="start" gap="3" wrap="wrap">
      <Box>
        <Text as="div" size="6" weight="bold">
          DDNS
        </Text>
        <Text as="p" color="gray" size="2">
          {t("ddns.description")}
        </Text>
      </Box>
      {settings && records && (
        <Flex gap="2">
          <Button variant="soft" color="gray" onClick={() => setSettingsOpen(true)}>
            <Settings size={15} aria-hidden />
            {t("ddns.settings")}
          </Button>
          <Button disabled={records.length === 0 || isPending("sync")} onClick={syncAll}>
            <RefreshCw size={15} aria-hidden className={isPending("sync") ? "animate-spin" : undefined} />
            {isPending("sync") ? t("ddns.syncing_short") : t("ddns.sync_now")}
          </Button>
        </Flex>
      )}
    </Flex>
  );

  if (!settings || !records) {
    return (
      <Flex direction="column" gap="4" className="p-4">
        {header}
        {error ? (
          <Callout.Root color="red" role="alert">
            <Flex align="center" justify="between" gap="3" wrap="wrap" asChild>
              <Callout.Text>
                {t("ddns.load_failed", { message: error })}
                <Button size="1" variant="soft" color="red" onClick={() => void reload()}>
                  {t("ddns.retry")}
                </Button>
              </Callout.Text>
            </Flex>
          </Callout.Root>
        ) : (
          <Text color="gray">{t("ddns.loading")}</Text>
        )}
      </Flex>
    );
  }

  return (
    <Flex direction="column" gap="4" className="p-4">
      {header}
      <StatusBar settings={settings} records={records} refreshError={error} onOpenSettings={() => setSettingsOpen(true)} />
      <Tabs.Root value={tab} onValueChange={setTab}>
        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Tabs.List>
            <Tabs.Trigger value="records">{t("ddns.records_tab", { count: records.length })}</Tabs.Trigger>
            <Tabs.Trigger value="logs">{t("ddns.logs_tab")}</Tabs.Trigger>
          </Tabs.List>
          {tab === "records" && records.length > 0 && (
            <Button variant="soft" onClick={() => setEditor({ record: null })}>
              <Plus size={15} aria-hidden />
              {t("ddns.add")}
            </Button>
          )}
        </Flex>
        <Tabs.Content value="records">
          <Box pt="3">
            <RecordList
              records={records}
              nodes={nodes}
              isSyncing={(id) => isPending(`sync:${id}`) || isPending("sync")}
              disabled={isPending("sync")}
              onAdd={() => setEditor({ record: null })}
              onSync={syncOne}
              onEdit={(record) => setEditor({ record })}
              onDelete={setRemoving}
              onShowLogs={(record) => {
                setLogRecord(record.record_name);
                setTab("logs");
              }}
            />
          </Box>
        </Tabs.Content>
        <Tabs.Content value="logs">
          <LogsPanel records={records} revision={revision} record={logRecord} onRecordChange={setLogRecord} />
        </Tabs.Content>
      </Tabs.Root>
      {editor && (
        <RecordEditor
          key={editor.record?.id ?? "new"}
          record={editor.record}
          nodes={nodes}
          globalTokenSet={settings.api_token_set}
          onClose={() => setEditor(null)}
          onSaved={saved}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => {
            setSettingsOpen(false);
            toast.success(t("ddns.settings_saved"));
            void reload();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("ddns.delete_title")}
          description={t("ddns.delete_help", { name: removing.record_name })}
          confirmLabel={t("ddns.delete")}
          pending={isPending(`delete:${removing.id}`)}
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Flex>
  );
}
