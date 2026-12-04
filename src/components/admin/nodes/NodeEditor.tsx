import { useMemo, useState, type ReactNode } from "react";
import { Button, Dialog, Flex, IconButton, SegmentedControl, Select, Switch, Tabs, Text, TextArea, TextField } from "@radix-ui/themes";
import { Copy, Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { errorMessage, nodeApi, type Node } from "./api.ts";
import { FIELD_TAB, formFromNode, patchFrom, validate, type FormErrors, type NodeForm } from "./form.ts";
import { CURRENCIES, CYCLES, type CycleKey } from "./model.ts";
import { TagInput } from "./TagInput.tsx";

export type EditorTab = "basic" | "billing" | "traffic";

function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor?: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <Flex direction="column" gap="1">
      <Text as="label" size="2" weight="medium" htmlFor={htmlFor}>
        {label}
      </Text>
      {children}
      {error ? (
        <Text size="1" color="red" role="alert">
          {error}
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

function SwitchRow({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Text as="label" size="2">
      <Flex gap="3" align="start" justify="between">
        <Flex direction="column">
          <Text weight="medium">{label}</Text>
          <Text size="1" color="gray">
            {description}
          </Text>
        </Flex>
        <Switch checked={checked} onCheckedChange={onChange} mt="1" />
      </Flex>
    </Text>
  );
}

function TokenField({ token }: { token: string }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <Field label={t("node_admin.token")} hint={t("node_admin.token_hint")}>
      <TextField.Root readOnly value={shown ? token : "•".repeat(Math.min(24, token.length || 12))} style={{ fontFamily: shown ? "var(--code-font-family)" : undefined }}>
        <TextField.Slot side="right">
          <IconButton type="button" size="1" variant="ghost" color="gray" onClick={() => setShown(!shown)} aria-label={shown ? t("node_admin.token_hide") : t("node_admin.token_show")}>
            {shown ? <EyeOff size={14} /> : <Eye size={14} />}
          </IconButton>
          <IconButton
            type="button"
            size="1"
            variant="ghost"
            color="gray"
            aria-label={t("copy")}
            onClick={() => navigator.clipboard.writeText(token).then(() => toast.success(t("copy_success")), () => toast.error(t("node_admin.copy_failed")))}
          >
            <Copy size={14} />
          </IconButton>
        </TextField.Slot>
      </TextField.Root>
    </Field>
  );
}

/** Edits a node: names and tags, billing, and the traffic limit, saved together. */
export function NodeEditor({
  node,
  groups,
  tab: initialTab = "basic",
  onClose,
  onSaved,
}: {
  node: Node;
  groups: string[];
  tab?: EditorTab;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const initial = useMemo(() => formFromNode(node), [node.uuid]); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState<NodeForm>(initial);
  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof NodeForm>(key: K, value: NodeForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const err = (key: keyof FormErrors) => (errors[key] ? t(`node_admin.${errors[key]}`) : undefined);

  const save = async () => {
    const found = validate(form);
    setErrors(found);
    const first = Object.keys(found)[0] as keyof FormErrors | undefined;
    if (first) {
      setTab(FIELD_TAB[first]);
      return;
    }
    const patch = patchFrom(initial, form);
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await nodeApi.edit(node.uuid, patch);
      toast.success(t("node_admin.saved", { name: patch.name ?? node.name }));
      onSaved();
    } catch (e) {
      toast.error(t("node_admin.save_failed", { message: errorMessage(e) }));
    } finally {
      setSaving(false);
    }
  };

  const cycleOptions: { key: CycleKey; label: string }[] = [
    ...CYCLES.map((cycle) => ({ key: cycle.key as CycleKey, label: t(`common.${cycle.key}`) })),
    { key: "once", label: t("common.once") },
    { key: "custom", label: t("node_admin.cycle_custom") },
    { key: "none", label: t("node_admin.cycle_none") },
  ];
  const currencyChoice = CURRENCIES.some((c) => c.symbol === form.currency) ? form.currency : "other";

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !saving && onClose()}>
      <Dialog.Content maxWidth="560px" aria-describedby={undefined}>
        <Dialog.Title mb="3">{t("node_admin.edit_title", { name: node.name })}</Dialog.Title>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Tabs.Root value={tab} onValueChange={(v) => setTab(v as EditorTab)}>
            <Tabs.List>
              <Tabs.Trigger value="basic">{t("node_admin.tab_basic")}</Tabs.Trigger>
              <Tabs.Trigger value="billing">{t("node_admin.tab_billing")}</Tabs.Trigger>
              <Tabs.Trigger value="traffic">{t("node_admin.tab_traffic")}</Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="basic">
              <Flex direction="column" gap="4" pt="4">
                <Flex gap="3" direction={{ initial: "column", sm: "row" }}>
                  <div className="flex-1">
                    <Field label={t("node_admin.name")} htmlFor="node-name" error={err("name")}>
                      <TextField.Root id="node-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
                    </Field>
                  </div>
                  <div className="flex-1">
                    <Field label={t("common.group")} htmlFor="node-group">
                      <TextField.Root id="node-group" list="node-groups" value={form.group} placeholder={t("node_admin.group_placeholder")} onChange={(e) => set("group", e.target.value)} />
                      <datalist id="node-groups">
                        {groups.map((group) => (
                          <option key={group} value={group} />
                        ))}
                      </datalist>
                    </Field>
                  </div>
                </Flex>
                <Field label={t("common.tags")} htmlFor="node-tags" hint={t("node_admin.tags_help")}>
                  <TagInput id="node-tags" value={form.tags} onChange={(tags) => set("tags", tags)} />
                </Field>
                <Field label={t("node_admin.remark")} htmlFor="node-remark" hint={t("node_admin.remark_hint")}>
                  <TextArea id="node-remark" rows={2} resize="vertical" value={form.remark} onChange={(e) => set("remark", e.target.value)} />
                </Field>
                <Field label={t("node_admin.public_remark")} htmlFor="node-public-remark" hint={t("node_admin.public_remark_hint")}>
                  <TextArea id="node-public-remark" rows={2} resize="vertical" value={form.publicRemark} onChange={(e) => set("publicRemark", e.target.value)} />
                </Field>
                <SwitchRow label={t("node_admin.hidden")} description={t("node_admin.hidden_hint")} checked={form.hidden} onChange={(v) => set("hidden", v)} />
                <TokenField token={node.token} />
              </Flex>
            </Tabs.Content>

            <Tabs.Content value="billing">
              <Flex direction="column" gap="4" pt="4">
                <Field label={t("node_admin.price_mode")} hint={t(`node_admin.price_mode_${form.priceMode}_hint`)}>
                  <SegmentedControl.Root value={form.priceMode} onValueChange={(v) => set("priceMode", v as NodeForm["priceMode"])}>
                    <SegmentedControl.Item value="paid">{t("node_admin.price_paid")}</SegmentedControl.Item>
                    <SegmentedControl.Item value="free">{t("common.free")}</SegmentedControl.Item>
                    <SegmentedControl.Item value="hidden">{t("node_admin.price_hidden")}</SegmentedControl.Item>
                  </SegmentedControl.Root>
                </Field>
                {form.priceMode === "paid" && (
                  <Flex gap="3">
                    <div className="flex-1">
                      <Field label={t("node_admin.price")} htmlFor="node-price" error={err("price")}>
                        <TextField.Root id="node-price" inputMode="decimal" value={form.price} placeholder="9.99" onChange={(e) => set("price", e.target.value)} />
                      </Field>
                    </div>
                    <div className="w-[9rem]">
                      <Field label={t("node_admin.currency")} error={err("currency")}>
                        <Select.Root value={currencyChoice} onValueChange={(v) => set("currency", v === "other" ? "" : v)}>
                          <Select.Trigger className="w-full" />
                          <Select.Content>
                            {CURRENCIES.map((currency) => (
                              <Select.Item key={currency.symbol} value={currency.symbol}>
                                {currency.symbol} {t(`node_admin.currency_${currency.key}`)}
                              </Select.Item>
                            ))}
                            <Select.Item value="other">{t("node_admin.currency_other")}</Select.Item>
                          </Select.Content>
                        </Select.Root>
                        {currencyChoice === "other" && (
                          <TextField.Root aria-label={t("node_admin.currency")} value={form.currency} placeholder="CHF" onChange={(e) => set("currency", e.target.value)} />
                        )}
                      </Field>
                    </div>
                  </Flex>
                )}
                <Flex gap="3">
                  <div className="flex-1">
                    <Field label={t("node_admin.cycle")} hint={form.cycle === "custom" ? t("node_admin.cycle_custom_hint") : undefined} error={err("customDays")}>
                      <Select.Root value={form.cycle} onValueChange={(v) => set("cycle", v as CycleKey)}>
                        <Select.Trigger className="w-full" />
                        <Select.Content>
                          {cycleOptions.map((option) => (
                            <Select.Item key={option.key} value={option.key}>
                              {option.label}
                            </Select.Item>
                          ))}
                        </Select.Content>
                      </Select.Root>
                    </Field>
                  </div>
                  {form.cycle === "custom" && (
                    <div className="w-[9rem]">
                      <Field label={t("node_admin.cycle_days")} htmlFor="node-days">
                        <TextField.Root id="node-days" inputMode="numeric" value={form.customDays} placeholder="45" onChange={(e) => set("customDays", e.target.value)}>
                          <TextField.Slot side="right">{t("common.day")}</TextField.Slot>
                        </TextField.Root>
                      </Field>
                    </div>
                  )}
                </Flex>
                <Field label={t("node_admin.expiry")} error={err("expiryDate")}>
                  <Flex gap="3" align="center" wrap="wrap">
                    <SegmentedControl.Root value={form.expiry} onValueChange={(v) => set("expiry", v as NodeForm["expiry"])}>
                      <SegmentedControl.Item value="date">{t("node_admin.expiry_date")}</SegmentedControl.Item>
                      <SegmentedControl.Item value="long">{t("common.long_term")}</SegmentedControl.Item>
                      <SegmentedControl.Item value="none">{t("node_admin.expiry_none")}</SegmentedControl.Item>
                    </SegmentedControl.Root>
                    {form.expiry === "date" && (
                      <TextField.Root type="date" aria-label={t("node_admin.expiry")} value={form.expiryDate} onChange={(e) => set("expiryDate", e.target.value)} />
                    )}
                  </Flex>
                </Field>
                <SwitchRow
                  label={t("admin.nodeTable.autoRenewal")}
                  description={t("admin.nodeTable.autoRenewalDescription")}
                  checked={form.autoRenewal}
                  onChange={(v) => set("autoRenewal", v)}
                />
              </Flex>
            </Tabs.Content>

            <Tabs.Content value="traffic">
              <Flex direction="column" gap="4" pt="4">
                <Field label={t("node_admin.traffic_limit")} htmlFor="node-traffic" hint={t("node_admin.traffic_limit_hint")} error={err("trafficLimit")}>
                  <Flex gap="2">
                    <TextField.Root id="node-traffic" className="flex-1" inputMode="decimal" value={form.trafficLimit} placeholder="0" onChange={(e) => set("trafficLimit", e.target.value)} />
                    <Select.Root value={form.trafficUnit} onValueChange={(v) => set("trafficUnit", v as NodeForm["trafficUnit"])}>
                      <Select.Trigger aria-label={t("node_admin.traffic_unit")} />
                      <Select.Content>
                        <Select.Item value="GB">GB</Select.Item>
                        <Select.Item value="TB">TB</Select.Item>
                      </Select.Content>
                    </Select.Root>
                  </Flex>
                </Field>
                <Field label={t("admin.nodeEdit.trafficLimitType")}>
                  <Select.Root value={form.trafficType} onValueChange={(v) => set("trafficType", v)}>
                    <Select.Trigger className="w-full" />
                    <Select.Content>
                      {["sum", "max", "min", "up", "down"].map((type) => (
                        <Select.Item key={type} value={type}>
                          {t(`admin.nodeEdit.trafficLimitType_${type}`)}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </Field>
              </Flex>
            </Tabs.Content>
          </Tabs.Root>

          <Flex justify="end" gap="3" mt="5">
            <Dialog.Close>
              <Button type="button" variant="soft" color="gray" disabled={saving}>
                {t("cancel")}
              </Button>
            </Dialog.Close>
            <Button type="submit" disabled={saving}>
              {saving ? t("node_admin.saving") : t("save")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}
