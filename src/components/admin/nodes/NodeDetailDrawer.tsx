import type { ReactNode } from "react";
import { Button, IconButton, Text } from "@radix-ui/themes";
import { Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import Flag from "@/components/Flag";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatBytes } from "@/utils/unitHelper";
import type { Node } from "./api.ts";

const mono = { fontFamily: "var(--code-font-family)" };

function copy(text: string, t: (key: string) => string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(t("copy_success")),
    () => toast.error(t("node_admin.copy_failed")),
  );
}

function Row({ label, children, copyText }: { label: string; children: ReactNode; copyText?: string }) {
  const { t } = useTranslation();
  return (
    <>
      <dt>
        <Text size="2" color="gray">
          {label}
        </Text>
      </dt>
      <dd className="flex min-w-0 items-start gap-2">
        <Text size="2" className="min-w-0 select-text" style={{ overflowWrap: "anywhere" }}>
          {children || <Text color="gray">—</Text>}
        </Text>
        {copyText && (
          <IconButton size="1" variant="ghost" color="gray" aria-label={t("copy")} onClick={() => copy(copyText, t)}>
            <Copy size={13} />
          </IconButton>
        )}
      </dd>
    </>
  );
}

/** The node's hardware and identity, from the side on desktop and from below on phones. */
export function NodeDetailDrawer({ node, onClose }: { node: Node; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();
  const date = (value: string) => (value ? new Date(value).toLocaleString(i18n.language) : "");
  const cpu = [node.cpu_name, node.cpu_cores ? t("node_admin.cores", { count: node.cpu_cores }) : ""].filter(Boolean).join(" · ");
  const system = [node.os, node.arch, node.virtualization].filter(Boolean).join(" · ");
  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} direction={isMobile ? "bottom" : "right"}>
      <DrawerContent>
        <DrawerHeader className="gap-1">
          <DrawerTitle className="flex items-center gap-2">
            <Flag flag={node.region} size="6" />
            {node.name}
          </DrawerTitle>
          <DrawerDescription>{t("admin.nodeDetail.machineDetail")}</DrawerDescription>
        </DrawerHeader>
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-3 overflow-y-auto px-4 pb-2">
          <Row label="IPv4" copyText={node.ipv4 || undefined}>
            {node.ipv4 && <span style={mono}>{node.ipv4}</span>}
          </Row>
          <Row label="IPv6" copyText={node.ipv6 || undefined}>
            {node.ipv6 && <span style={mono}>{node.ipv6}</span>}
          </Row>
          <Row label={t("admin.nodeDetail.os")}>{system}</Row>
          <Row label={t("node_admin.kernel")}>{node.kernel_version}</Row>
          <Row label="CPU">{cpu}</Row>
          <Row label="GPU">{node.gpu_name}</Row>
          <Row label={t("admin.nodeDetail.memTotal")}>{node.mem_total ? formatBytes(node.mem_total) : ""}</Row>
          <Row label="Swap">{node.swap_total ? formatBytes(node.swap_total) : ""}</Row>
          <Row label={t("admin.nodeDetail.diskTotal")}>{node.disk_total ? formatBytes(node.disk_total) : ""}</Row>
          <Row label={t("admin.nodeDetail.clientVersion")}>{node.version}</Row>
          <Row label="UUID" copyText={node.uuid}>
            <span style={mono}>{node.uuid}</span>
          </Row>
          <Row label={t("admin.nodeDetail.createdAt")}>{date(node.created_at)}</Row>
          <Row label={t("admin.nodeDetail.updatedAt")}>{date(node.updated_at)}</Row>
        </dl>
        <DrawerFooter>
          <DrawerClose asChild>
            <Button variant="soft" color="gray">
              {t("close")}
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
