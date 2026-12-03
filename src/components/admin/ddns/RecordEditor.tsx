import { useMemo, useState, type ReactNode } from "react";
import { Button, Callout, Checkbox, Dialog, Flex, SegmentedControl, Select, Separator, Switch, Text, TextArea, TextField } from "@radix-ui/themes";
import { CircleX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ddnsApi, errorMessage, type DDNSNode, type DDNSRecord, type SyncResult } from "./api.ts";
import { NodePicker } from "./NodePicker.tsx";
import { validateRecord, type DraftErrors, type RecordDraft } from "./validate.ts";

const ttlOptions = [1, 60, 120, 300, 600, 900, 1800, 3600, 7200, 18000, 43200, 86400];

function draftFrom(record: DDNSRecord | null): RecordDraft {
  return record
    ? {
        record_name: record.record_name,
        record_type: record.record_type,
        zone_id: record.zone_id,
        source_node: [...record.source_node],
        ttl: record.ttl,
        proxied: record.proxied,
        comment: record.comment,
        api_token: "",
        clear_api_token: false,
      }
    : { record_name: "", record_type: "A", zone_id: "", source_node: [], ttl: 1, proxied: false, comment: "", api_token: "", clear_api_token: false };
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Flex direction="column" gap="3">
      <Flex direction="column" gap="1">
        <Text size="2" weight="bold">
          {title}
        </Text>
        {hint && (
          <Text size="1" color="gray">
            {hint}
          </Text>
        )}
      </Flex>
      {children}
    </Flex>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
      <Text size="1" color="gray" weight="medium">
        {label}
      </Text>
      {children}
      {error ? (
        <Text size="1" color="red" role="alert">
          {t(error)}
        </Text>
      ) : (
        hint && (
          <Text size="1" color="gray">
            {hint}
          </Text>
        )
      )}
    </Flex>
  );
}

export type SavedRecord = { record: DDNSRecord; result?: SyncResult; syncError?: string; created: boolean };

export function RecordEditor({
  record,
  nodes,
  globalTokenSet,
  onClose,
  onSaved,
}: {
  record: DDNSRecord | null;
  nodes: DDNSNode[];
  globalTokenSet: boolean;
  onClose: () => void;
  onSaved: (saved: SavedRecord) => void;
}) {
  const { t } = useTranslation();
  const initial = useMemo(() => draftFrom(record), [record]);
  const [draft, setDraft] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const errors: DraftErrors = validateRecord(draft);
  const shown: DraftErrors = attempted ? errors : {};
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const [advancedOpen, setAdvancedOpen] = useState(!!(record?.zone_id || record?.api_token_set || record?.comment));
  const advancedError = !!(shown.zone_id || shown.api_token || shown.comment);
  const canSync = globalTokenSet || !!draft.api_token.trim() || (!!record?.api_token_set && !draft.clear_api_token);
  const update = (patch: Partial<RecordDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const save = async () => {
    setAttempted(true);
    if (Object.keys(errors).length > 0) {
      if (errors.zone_id || errors.api_token || errors.comment) setAdvancedOpen(true);
      return;
    }
    setSaving(true);
    setServerError("");
    try {
      const saved = await ddnsApi.saveRecord(record?.id ?? null, draft);
      let result: SavedRecord = { record: saved, created: !record };
      if (canSync) {
        try {
          const synced = await ddnsApi.syncRecord(saved.id);
          result = { ...result, record: synced.record, result: synced.result };
        } catch (e) {
          result = { ...result, syncError: errorMessage(e) };
        }
      }
      onSaved(result);
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const family = draft.record_type === "AAAA" ? "IPv6" : "IPv4";
  return (
    <Dialog.Root open onOpenChange={(open) => !open && requestClose()}>
      <Dialog.Content maxWidth="720px">
        <Dialog.Title>{record ? t("ddns.edit_title") : t("ddns.add_title")}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          {[record?.record_name, canSync ? t("ddns.editor_sync_hint") : t("ddns.editor_no_token_hint")].filter(Boolean).join(" · ")}
        </Dialog.Description>
        <Flex direction="column" gap="5">
          {serverError && (
            <Callout.Root color="red" role="alert">
              <Callout.Icon>
                <CircleX size={16} />
              </Callout.Icon>
              <Callout.Text>{serverError}</Callout.Text>
            </Callout.Root>
          )}
          <Section title={t("ddns.section_basic")}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
              <Field label={t("ddns.field_name")} error={shown.record_name}>
                <TextField.Root
                  aria-label={t("ddns.field_name")}
                  value={draft.record_name}
                  disabled={saving}
                  autoFocus={!record}
                  placeholder="home.example.com"
                  onChange={(e) => update({ record_name: e.target.value })}
                  color={shown.record_name ? "red" : undefined}
                />
              </Field>
              <Field label={t("ddns.field_type")}>
                <SegmentedControl.Root
                  value={draft.record_type}
                  onValueChange={(v) => update({ record_type: v as RecordDraft["record_type"] })}
                  disabled={saving}
                  aria-label={t("ddns.field_type")}
                >
                  <SegmentedControl.Item value="A">A · IPv4</SegmentedControl.Item>
                  <SegmentedControl.Item value="AAAA">AAAA · IPv6</SegmentedControl.Item>
                </SegmentedControl.Root>
              </Field>
            </div>
          </Section>
          <Separator size="4" />
          <Section title={t("ddns.section_sources")} hint={t("ddns.source_hint", { family })}>
            <NodePicker
              nodes={nodes}
              type={draft.record_type}
              value={draft.source_node}
              disabled={saving}
              onChange={(source_node) => update({ source_node })}
            />
            {shown.source_node && (
              <Text size="1" color="red" role="alert">
                {t(shown.source_node)}
              </Text>
            )}
          </Section>
          <Separator size="4" />
          <Section title="Cloudflare">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("ddns.field_proxy")} hint={t("ddns.proxy_help")}>
                <Text as="label" size="2">
                  <Flex gap="2" align="center">
                    <Switch
                      checked={draft.proxied}
                      disabled={saving}
                      onCheckedChange={(proxied) => update({ proxied, ttl: proxied ? 1 : draft.ttl })}
                    />
                    {draft.proxied ? t("ddns.proxy_on") : t("ddns.proxy_off")}
                  </Flex>
                </Text>
              </Field>
              <Field label="TTL" error={shown.ttl}>
                <Select.Root
                  value={String(draft.proxied ? 1 : draft.ttl)}
                  disabled={saving || draft.proxied}
                  onValueChange={(v) => update({ ttl: Number(v) })}
                >
                  <Select.Trigger aria-label="TTL" />
                  <Select.Content>
                    {[...new Set([...ttlOptions, draft.ttl])]
                      .sort((a, b) => a - b)
                      .map((ttl) => (
                        <Select.Item key={ttl} value={String(ttl)}>
                          {ttl === 1 ? t("ddns.ttl_auto_option") : t("ddns.ttl_seconds", { value: ttl })}
                        </Select.Item>
                      ))}
                  </Select.Content>
                </Select.Root>
              </Field>
            </div>
            <details open={advancedOpen || advancedError} onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}>
              <summary className="cursor-pointer select-none text-[13px] text-[var(--gray-11)]">{t("ddns.section_advanced")}</summary>
              <Flex direction="column" gap="3" mt="3">
                <Field label={t("ddns.field_zone")} error={shown.zone_id} hint={t("ddns.zone_help")}>
                  <TextField.Root
                    aria-label={t("ddns.field_zone")}
                    value={draft.zone_id}
                    disabled={saving}
                    placeholder={t("ddns.zone_placeholder")}
                    onChange={(e) => update({ zone_id: e.target.value })}
                    style={{ fontFamily: "var(--code-font-family)" }}
                  />
                </Field>
                <Field label={t("ddns.field_record_token")} error={shown.api_token}>
                  <TextField.Root
                    type="password"
                    autoComplete="new-password"
                    aria-label={t("ddns.field_record_token")}
                    value={draft.api_token}
                    disabled={saving}
                    placeholder={record?.api_token_set ? t("ddns.token_keep") : t("ddns.record_token_global")}
                    onChange={(e) => update({ api_token: e.target.value, clear_api_token: false })}
                  />
                  {record?.api_token_set && (
                    <Text as="label" size="2">
                      <Flex gap="2" align="center">
                        <Checkbox
                          checked={draft.clear_api_token}
                          disabled={saving}
                          onCheckedChange={(v) => update({ clear_api_token: v === true, api_token: v ? "" : draft.api_token })}
                        />
                        {t("ddns.use_global_token")}
                      </Flex>
                    </Text>
                  )}
                </Field>
                <Field label={t("ddns.field_comment")} error={shown.comment}>
                  <TextArea
                    aria-label={t("ddns.field_comment")}
                    value={draft.comment}
                    disabled={saving}
                    placeholder={t("ddns.comment_placeholder")}
                    onChange={(e) => update({ comment: e.target.value })}
                  />
                </Field>
              </Flex>
            </details>
          </Section>
          {confirmDiscard ? (
            <Callout.Root color="amber" variant="surface">
              <Flex align="center" justify="between" gap="3" wrap="wrap" asChild>
                <Callout.Text>
                  {t("ddns.discard_prompt")}
                  <Flex gap="2">
                    <Button size="1" variant="soft" color="gray" onClick={() => setConfirmDiscard(false)}>
                      {t("ddns.keep_editing")}
                    </Button>
                    <Button size="1" color="amber" onClick={onClose}>
                      {t("ddns.discard")}
                    </Button>
                  </Flex>
                </Callout.Text>
              </Flex>
            </Callout.Root>
          ) : (
            <Flex justify="between" align="center" gap="3" wrap="wrap">
              <Text size="1" color="gray">
                {dirty ? t("ddns.unsaved") : ""}
              </Text>
              <Flex gap="3">
                <Button variant="soft" color="gray" disabled={saving} onClick={requestClose}>
                  {t("ddns.cancel")}
                </Button>
                <Button disabled={saving || (!!record && !dirty)} onClick={save}>
                  {saving ? t("ddns.saving") : t("ddns.save")}
                </Button>
              </Flex>
            </Flex>
          )}
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}
