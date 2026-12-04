import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Flex, IconButton, Switch, Text } from "@radix-ui/themes";
import { ChevronDown, Download, RefreshCw, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { isNewerVersion } from "@/utils/version";

type Release = { version: string; requires_api?: number; compatible: boolean };
type FrontendStatus = {
  source: "embedded" | "installed";
  version: string;
  embedded_version: string;
  installed_version: string;
  api_level: number;
  auto_update: boolean;
  updating: boolean;
  check: { checked_at: string; latest: Release | null; available: Release | null; error?: string } | null;
};

async function request(path: string, method = "GET", body?: unknown): Promise<FrontendStatus> {
  const response = await fetch(`/api/admin/frontend${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let result: { status?: string; message?: string; data?: FrontendStatus } = {};
  try {
    result = await response.json();
  } catch {
    // A proxy error page; fall back to the HTTP status.
  }
  if (!response.ok || result.status !== "success" || !result.data) throw new Error(result.message || `HTTP ${response.status}`);
  return result.data;
}

const OPEN_KEY = "komari:frontend-update-open";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Shows which web interface is in use and installs compatible web releases. */
export default function FrontendUpdateCard() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<FrontendStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<"" | "check" | "update" | "rollback" | "auto">("");
  // Collapsed by default; the choice is remembered in this browser.
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === "1");
  const toggle = () => {
    const next = !open;
    localStorage.setItem(OPEN_KEY, next ? "1" : "0");
    setOpen(next);
  };

  useEffect(() => {
    request("")
      .then(setStatus)
      .catch((e) => setLoadError(message(e)));
  }, []);

  const run = useCallback(
    async (action: "check" | "update" | "rollback", path: string) => {
      setBusy(action);
      try {
        const next = await request(path, "POST");
        setStatus(next);
        if (action === "update" || action === "rollback") {
          const text =
            action === "update"
              ? t("frontend_update.updated", { version: next.version })
              : t("frontend_update.rolled_back", { version: next.version });
          toast.success(text, { action: { label: t("frontend_update.reload"), onClick: () => window.location.reload() }, duration: 15000 });
        }
      } catch (e) {
        toast.error(message(e));
        // A failed check still records its result.
        request("").then(setStatus).catch(() => {});
      } finally {
        setBusy("");
      }
    },
    [t],
  );

  const setAuto = async (enabled: boolean) => {
    setBusy("auto");
    try {
      setStatus(await request("/settings", "PUT", { auto_update: enabled }));
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy("");
    }
  };

  if (loadError) {
    return (
      <Card>
        <Text size="2" color="red">
          {t("frontend_update.load_failed", { message: loadError })}
        </Text>
      </Card>
    );
  }
  if (!status) return null;

  const check = status.check;
  // The last check may predate an update or a rollback: only a release newer
  // than the frontend in use is an update, and the newest compatible one may
  // be one again after a rollback.
  let available = check?.available && isNewerVersion(check.available.version, status.version) ? check.available : null;
  if (!available && check?.latest?.compatible && isNewerVersion(check.latest.version, status.version)) available = check.latest;
  let summary: { text: string; color?: "red" | "amber" | "green" } = { text: t("frontend_update.never_checked") };
  if (check?.error) summary = { text: t("frontend_update.check_failed", { message: check.error }), color: "red" };
  else if (available) summary = { text: t("frontend_update.available", { version: available.version }), color: "green" };
  else if (check?.latest && !check.latest.compatible && isNewerVersion(check.latest.version, status.version))
    summary = { text: t("frontend_update.needs_server", { version: check.latest.version, level: check.latest.requires_api }), color: "amber" };
  else if (check) summary = { text: t("frontend_update.up_to_date") };
  const checkedAt = check ? new Date(check.checked_at).toLocaleString(i18n.language) : "";
  const working = busy !== "" || status.updating;
  // The collapsed row keeps one short line; the full text is in the details.
  let short = summary.text;
  if (check?.error) short = t("frontend_update.check_failed_short");
  else if (!available && check?.latest && !check.latest.compatible && isNewerVersion(check.latest.version, status.version))
    short = t("frontend_update.needs_server_short");

  return (
    <Card size="1">
      <Flex direction="column" gap="3">
        <Flex justify="between" align="center" gap="2" wrap="wrap">
          <Flex align="center" gap="2" wrap="wrap" style={{ minWidth: 0 }}>
            <Text size="2" weight="bold">
              {t("frontend_update.title")}
            </Text>
            <Badge variant="surface" color="gray">
              {status.version}
            </Badge>
            <Badge variant="soft" color={status.source === "installed" ? "blue" : "gray"}>
              {status.source === "installed" ? t("frontend_update.source_installed") : t("frontend_update.source_embedded")}
            </Badge>
            <Text size="1" color={summary.color ?? "gray"} title={summary.text}>
              {short}
            </Text>
            {status.auto_update && (
              <Badge variant="soft" color="green">
                {t("frontend_update.auto_badge")}
              </Badge>
            )}
          </Flex>
          <Flex align="center" gap="2">
            {available && (
              <Button size="1" disabled={working} onClick={() => run("update", "/update")}>
                <Download size={13} aria-hidden />
                {busy === "update" ? t("frontend_update.updating") : t("frontend_update.update_to", { version: available.version })}
              </Button>
            )}
            <Button size="1" variant="soft" disabled={working} onClick={() => run("check", "/check")}>
              <RefreshCw size={13} className={busy === "check" ? "animate-spin" : undefined} aria-hidden />
              {busy === "check" ? t("frontend_update.checking") : t("frontend_update.check")}
            </Button>
            <IconButton
              size="1"
              variant="ghost"
              color="gray"
              aria-expanded={open}
              aria-label={open ? t("frontend_update.collapse") : t("frontend_update.expand")}
              title={open ? t("frontend_update.collapse") : t("frontend_update.expand")}
              onClick={toggle}
            >
              <ChevronDown size={15} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 150ms" }} />
            </IconButton>
          </Flex>
        </Flex>
        {open && (
          <Flex direction="column" gap="3" pt="3" style={{ borderTop: "1px solid var(--gray-a5)" }}>
            <Text size="1" color="gray">
              {t("frontend_update.description")}
            </Text>
            <Text size="2" color={summary.color}>
              {summary.text}
              {checkedAt && (
                <Text size="1" color="gray">
                  {" · "}
                  {t("frontend_update.checked_at", { time: checkedAt })}
                </Text>
              )}
            </Text>
            <Flex justify="between" align="center" gap="3" wrap="wrap">
              <Text as="label" size="2">
                <Flex gap="2" align="center">
                  <Switch checked={status.auto_update} disabled={working} onCheckedChange={setAuto} />
                  <span>{t("frontend_update.auto_update")}</span>
                </Flex>
              </Text>
              {status.source === "installed" && (
                <Button size="1" variant="soft" color="gray" disabled={working} onClick={() => run("rollback", "/rollback")}>
                  <RotateCcw size={13} aria-hidden />
                  {t("frontend_update.rollback", { version: status.embedded_version })}
                </Button>
              )}
            </Flex>
            <Text size="1" color="gray">
              {t("frontend_update.footnote", { embedded: status.embedded_version, level: status.api_level })}
            </Text>
          </Flex>
        )}
      </Flex>
    </Card>
  );
}
