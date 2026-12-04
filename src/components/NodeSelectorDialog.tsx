import React from "react";
import { Dialog, Button, Flex, Text } from "@radix-ui/themes";
import NodeSelector from "./NodeSelector";
import { useNodeDetails } from "@/contexts/NodeDetailsContext";
import { useTranslation } from "react-i18next";

interface NodeSelectorDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  value: string[];
  onChange: (uuids: string[]) => void;
  title?: React.ReactNode;
  className?: string;
  /** Kept for callers; the count is always shown in the footer. */
  hiddenDescription?: boolean;
  hiddenUuidOnlyClient?: boolean;
  children?: React.ReactNode; // 新增 children 属性
}

const NodeSelectorDialog: React.FC<NodeSelectorDialogProps> = ({
  open: openProp,
  onOpenChange: onOpenChangeProp,
  value,
  onChange,
  title,
  className,
  hiddenUuidOnlyClient,
  children, // 解构 children
}) => {
  const { t } = useTranslation();
  const { nodeDetail } = useNodeDetails();
  // 自动/受控弹窗开关
  const [autoOpen, setAutoOpen] = React.useState(false);
  const open = openProp !== undefined ? openProp : autoOpen;
  const onOpenChange = onOpenChangeProp || setAutoOpen;
  // 临时选中，只有点击确定才提交
  const [temp, setTemp] = React.useState<string[]>(value ?? []);
  React.useEffect(() => {
    if (open) setTemp(value ?? []);
  }, [open, value]);

  const total = React.useMemo(
    () => (hiddenUuidOnlyClient ? nodeDetail.filter((n) => !n.is_only_client) : nodeDetail).length,
    [nodeDetail, hiddenUuidOnlyClient],
  );

  const handleOk = () => {
    onChange(temp);
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger>
        {children ? children : <Button>{title || t("node_picker.title")}</Button>}
      </Dialog.Trigger>
      <Dialog.Content maxWidth="640px" aria-describedby={undefined}>
        <Dialog.Title>{title || t("node_picker.title")}</Dialog.Title>
        <NodeSelector
          value={temp}
          onChange={setTemp}
          className={className}
          hiddenUuidOnlyClient={hiddenUuidOnlyClient}
          hiddenDescription
        />
        <Flex justify="between" align="center" gap="3" mt="4" wrap="wrap">
          <Text size="2" color="gray">
            {t("common.selected_total", { count: temp.length, total })}
          </Text>
          <Flex gap="2">
            <Dialog.Close>
              <Button variant="soft" color="gray">
                {t("common.cancel")}
              </Button>
            </Dialog.Close>
            <Button onClick={handleOk}>{t("common.done")}</Button>
          </Flex>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
};

export default NodeSelectorDialog;
