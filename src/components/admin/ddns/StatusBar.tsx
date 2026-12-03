import { Badge, Button, Callout, Card, Flex, Text } from "@radix-ui/themes";
import { CircleCheck, CircleX, Clock, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DDNSRecord, DDNSSettings } from "./api.ts";
import { formatRelative, formatUntil } from "./format.ts";
import { countStatuses, lastRun, statusColor, statusOrder, type RecordStatus } from "./status.ts";

const icons: Record<RecordStatus, typeof CircleCheck> = {
  ok: CircleCheck,
  updated: CircleCheck,
  pending: Clock,
  no_source: TriangleAlert,
  error: CircleX,
};

// Only statuses that need attention are counted in the bar.
const attention = statusOrder.filter((s) => s !== "ok" && s !== "updated");

export function StatusBadge({ status, onClick, label }: { status: RecordStatus; onClick?: () => void; label?: string }) {
  const { t } = useTranslation();
  const Icon = icons[status];
  const badge = (
    <Badge variant="soft" color={statusColor[status]}>
      <Icon size={12} aria-hidden />
      {label ?? t(`ddns.status_${status}`)}
    </Badge>
  );
  if (!onClick) return badge;
  return (
    <button type="button" onClick={onClick} className="cursor-pointer rounded-sm" title={t("ddns.show_record_logs")}>
      {badge}
    </button>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2 shrink-0 rounded-full"
      style={{ background: `var(--${color}-9)`, boxShadow: `0 0 0 3px var(--${color}-a4)` }}
    />
  );
}

export function StatusBar({
  settings,
  records,
  refreshError,
  onOpenSettings,
}: {
  settings: DDNSSettings;
  records: DDNSRecord[];
  refreshError: string;
  onOpenSettings: () => void;
}) {
  const { t, i18n } = useTranslation();
  const counts = countStatuses(records);
  const last = lastRun(records);
  const ready = settings.api_token_set || records.some((r) => r.api_token_set);
  const dot = !settings.enabled ? "gray" : ready ? "green" : "amber";
  const next = settings.next_run_at ? formatUntil(settings.next_run_at, i18n.language) : null;
  const meta = [
    settings.enabled ? t("ddns.every_minutes", { count: settings.interval }) : null,
    settings.running
      ? t("ddns.syncing")
      : last
        ? t("ddns.last_run", { time: formatRelative(last, i18n.language, Date.now(), t("ddns.just_now")) })
        : t("ddns.never_run"),
    settings.enabled && settings.next_run_at && !settings.running
      ? next
        ? t("ddns.next_run", { time: next })
        : t("ddns.next_run_soon")
      : null,
  ].filter(Boolean);

  return (
    <Flex direction="column" gap="3">
      {!settings.api_token_set && (
        <Callout.Root color="amber" variant="surface">
          <Callout.Icon>
            <TriangleAlert size={16} />
          </Callout.Icon>
          <Flex align="center" justify="between" gap="3" wrap="wrap" asChild>
            <Callout.Text>
              {t("ddns.setup_token")}
              <Button size="1" variant="soft" color="amber" onClick={onOpenSettings}>
                {t("ddns.open_settings")}
              </Button>
            </Callout.Text>
          </Flex>
        </Callout.Root>
      )}
      <Card size="1">
        <Flex justify="between" align="center" gap="3" wrap="wrap">
          <Flex align="center" gap="2" wrap="wrap" style={{ minWidth: 0 }}>
            <Dot color={dot} />
            <Text size="2" weight="bold">
              {settings.enabled ? t("ddns.schedule_on") : t("ddns.schedule_off")}
            </Text>
            <Text size="2" color="gray">
              {meta.join(" · ")}
            </Text>
            {attention
              .filter((s) => counts[s] > 0)
              .map((s) => (
                <StatusBadge key={s} status={s} label={`${t(`ddns.status_${s}`)} ${counts[s]}`} />
              ))}
          </Flex>
          <Flex gap="2" align="center" wrap="wrap">
            <Badge variant="soft" color={settings.api_token_set ? "green" : "amber"}>
              {settings.api_token_set ? t("ddns.token_set") : t("ddns.token_unset")}
            </Badge>
            <Badge variant="soft" color="gray">
              {settings.notify ? t("ddns.notify_on") : t("ddns.notify_off")}
            </Badge>
          </Flex>
        </Flex>
        {refreshError && (
          <Text as="p" size="1" color="red" mt="2" role="status">
            {t("ddns.refresh_failed", { message: refreshError })}
          </Text>
        )}
      </Card>
    </Flex>
  );
}
