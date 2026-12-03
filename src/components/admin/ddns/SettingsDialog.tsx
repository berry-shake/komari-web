import { useState, type ReactNode } from "react";
import { Button, Callout, Checkbox, Dialog, Flex, Switch, Text, TextField } from "@radix-ui/themes";
import { CircleX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ddnsApi, errorMessage, type DDNSSettings } from "./api.ts";
import { intervalError, tokenError } from "./validate.ts";

function Row({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Flex direction="column" gap="1">
      <Text size="2" weight="medium">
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

function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <Text as="label" size="2">
      <Flex gap="3" align="start">
        <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} mt="1" />
        <Flex direction="column" gap="1">
          <Text weight="medium">{label}</Text>
          <Text size="1" color="gray">
            {hint}
          </Text>
        </Flex>
      </Flex>
    </Text>
  );
}

export function SettingsDialog({
  settings,
  onClose,
  onSaved,
}: {
  settings: DDNSSettings;
  onClose: () => void;
  onSaved: (settings: DDNSSettings) => void;
}) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [notify, setNotify] = useState(settings.notify);
  const [intervalText, setIntervalText] = useState(String(settings.interval));
  const [token, setToken] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const intervalProblem = intervalError(Number(intervalText));
  const tokenProblem = tokenError(token.trim());
  const dirty =
    enabled !== settings.enabled || notify !== settings.notify || Number(intervalText) !== settings.interval || !!token || clearToken;

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };
  const save = async () => {
    if (intervalProblem || tokenProblem) return;
    setSaving(true);
    setServerError("");
    try {
      await ddnsApi.saveSettings({
        enabled,
        notify,
        interval: Number(intervalText),
        api_token: token.trim() || undefined,
        clear_api_token: clearToken,
      });
      onSaved(await ddnsApi.settings());
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && requestClose()}>
      <Dialog.Content maxWidth="560px">
        <Dialog.Title>{t("ddns.settings_title")}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          {t("ddns.settings_desc")}
        </Dialog.Description>
        <Flex direction="column" gap="4">
          {serverError && (
            <Callout.Root color="red" role="alert">
              <Callout.Icon>
                <CircleX size={16} />
              </Callout.Icon>
              <Callout.Text>{serverError}</Callout.Text>
            </Callout.Root>
          )}
          <Row label={t("ddns.field_token")} hint={t("ddns.token_help")} error={tokenProblem}>
            <TextField.Root
              type="password"
              autoComplete="new-password"
              aria-label={t("ddns.field_token")}
              value={token}
              disabled={saving}
              placeholder={settings.api_token_set ? t("ddns.token_keep") : t("ddns.token_enter")}
              onChange={(e) => {
                setToken(e.target.value);
                setClearToken(false);
              }}
            />
            {settings.api_token_set && (
              <Text as="label" size="2">
                <Flex gap="2" align="center">
                  <Checkbox
                    checked={clearToken}
                    disabled={saving}
                    onCheckedChange={(v) => {
                      setClearToken(v === true);
                      if (v) setToken("");
                    }}
                  />
                  {t("ddns.clear_token")}
                </Flex>
              </Text>
            )}
          </Row>
          <Row label={t("ddns.field_interval")} hint={t("ddns.interval_help")} error={intervalProblem}>
            <TextField.Root
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              aria-label={t("ddns.field_interval")}
              value={intervalText}
              disabled={saving}
              onChange={(e) => setIntervalText(e.target.value)}
              style={{ maxWidth: 160 }}
            />
          </Row>
          <Toggle label={t("ddns.field_schedule")} hint={t("ddns.schedule_help")} checked={enabled} disabled={saving} onChange={setEnabled} />
          <Toggle label={t("ddns.field_notify")} hint={t("ddns.notify_help")} checked={notify} disabled={saving} onChange={setNotify} />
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
            <Flex justify="between" align="center" gap="3" wrap="wrap" mt="2">
              <Text size="1" color="gray">
                {dirty ? t("ddns.unsaved") : ""}
              </Text>
              <Flex gap="3">
                <Button variant="soft" color="gray" disabled={saving} onClick={requestClose}>
                  {t("ddns.cancel")}
                </Button>
                <Button disabled={saving || !dirty || !!intervalProblem || !!tokenProblem} onClick={save}>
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
