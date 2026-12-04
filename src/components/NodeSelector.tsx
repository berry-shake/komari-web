import React from "react";
import { Text } from "@radix-ui/themes";
import { useNodeDetails } from "@/contexts/NodeDetailsContext";
import { useTranslation } from "react-i18next";
import { NodeChecklist } from "./NodeChecklist";

interface NodeSelectorProps {
  className?: string;
  hiddenDescription?: boolean;
  value: string[]; // uuid 列表
  onChange: (uuids: string[]) => void;
  hiddenUuidOnlyClient?: boolean;
}

const NodeSelector: React.FC<NodeSelectorProps> = ({
  className = "",
  hiddenDescription = false,
  value,
  onChange,
  hiddenUuidOnlyClient = false,
}) => {
  const { nodeDetail, isLoading, error } = useNodeDetails();
  const { t } = useTranslation();
  const nodes = React.useMemo(
    () => (hiddenUuidOnlyClient ? nodeDetail.filter((n) => !n.is_only_client) : nodeDetail),
    [nodeDetail, hiddenUuidOnlyClient],
  );
  if (isLoading) return <Text color="gray">{t("loading")}</Text>;
  if (error) return <Text color="red">{error}</Text>;

  return (
    <div className={className}>
      <NodeChecklist nodes={nodes} value={value ?? []} onChange={onChange} />
      {!hiddenDescription && (
        <Text as="p" size="1" color="gray" mt="2">
          {t("common.selected_total", { count: value?.length ?? 0, total: nodes.length })}
        </Text>
      )}
    </div>
  );
};

export default NodeSelector;
