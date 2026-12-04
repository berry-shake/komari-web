// The edit form's state, its validation, and the change it sends.
import { billingExpiryFromDate, toDateInputValue } from "../../../utils/dateInput.ts";
import type { NodePatch } from "./api.ts";
import { cycleDays, cycleKey, expiryOf, formatTags, longTermDate, NO_EXPIRY, parseTags, priceMode, type CycleKey, type PriceMode, type Tag } from "./model.ts";

export type TrafficUnit = "GB" | "TB";
export type ExpiryMode = "none" | "date" | "long";

export type NodeForm = {
  name: string;
  group: string;
  tags: Tag[];
  remark: string;
  publicRemark: string;
  hidden: boolean;
  priceMode: PriceMode;
  price: string;
  currency: string;
  cycle: CycleKey;
  customDays: string;
  expiry: ExpiryMode;
  expiryDate: string;
  autoRenewal: boolean;
  trafficLimit: string;
  trafficUnit: TrafficUnit;
  trafficType: string;
};

export type FormNode = {
  name: string;
  group?: string;
  tags?: string;
  remark?: string;
  public_remark?: string;
  hidden?: boolean;
  price: number;
  currency?: string;
  billing_cycle: number;
  expired_at: string;
  auto_renewal?: boolean;
  traffic_limit?: number;
  traffic_limit_type?: string;
};

const GB = 1024 ** 3;
const TB = 1024 ** 4;

/** A byte count as a number in GB or TB, without float noise. */
function trafficFields(bytes: number): { trafficLimit: string; trafficUnit: TrafficUnit } {
  if (!bytes || bytes <= 0) return { trafficLimit: "", trafficUnit: "GB" };
  const unit: TrafficUnit = bytes >= TB && (bytes / TB) * 100 === Math.round((bytes / TB) * 100) ? "TB" : "GB";
  const value = bytes / (unit === "TB" ? TB : GB);
  return { trafficLimit: String(Number(value.toFixed(2))), trafficUnit: unit };
}

export function formFromNode(node: FormNode, now = Date.now()): NodeForm {
  const expiry = expiryOf(node.expired_at, now);
  const cycle = cycleKey(node.billing_cycle);
  return {
    name: node.name ?? "",
    group: node.group ?? "",
    tags: parseTags(node.tags),
    remark: node.remark ?? "",
    publicRemark: node.public_remark ?? "",
    hidden: !!node.hidden,
    priceMode: priceMode(node.price),
    price: node.price > 0 ? String(node.price) : "",
    currency: node.currency || "$",
    cycle,
    customDays: cycle === "custom" && node.billing_cycle > 0 ? String(node.billing_cycle) : "",
    expiry: expiry.kind === "none" ? "none" : expiry.kind === "long" ? "long" : "date",
    expiryDate: expiry.kind === "none" || expiry.kind === "long" ? "" : toDateInputValue(node.expired_at),
    autoRenewal: !!node.auto_renewal,
    ...trafficFields(node.traffic_limit ?? 0),
    trafficType: node.traffic_limit_type || "max",
  };
}

export type FormErrors = Partial<Record<"name" | "price" | "currency" | "customDays" | "expiryDate" | "trafficLimit", string>>;

/** Error message keys under node_admin, by field. */
export function validate(form: NodeForm): FormErrors {
  const errors: FormErrors = {};
  if (!form.name.trim()) errors.name = "error_name";
  if (form.priceMode === "paid") {
    const price = Number(form.price);
    if (!form.price.trim() || !Number.isFinite(price) || price <= 0) errors.price = "error_price";
    if (!form.currency.trim()) errors.currency = "error_currency";
  }
  if (form.cycle === "custom") {
    const days = Number(form.customDays);
    if (!Number.isInteger(days) || days < 1) errors.customDays = "error_days";
  }
  if (form.expiry === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(form.expiryDate)) errors.expiryDate = "error_date";
  if (form.trafficLimit.trim()) {
    const value = Number(form.trafficLimit);
    if (!Number.isFinite(value) || value < 0) errors.trafficLimit = "error_traffic";
  }
  return errors;
}

/** Which tab holds a field, to show the first error. */
export const FIELD_TAB: Record<keyof FormErrors, "basic" | "billing" | "traffic"> = {
  name: "basic",
  price: "billing",
  currency: "billing",
  customDays: "billing",
  expiryDate: "billing",
  trafficLimit: "traffic",
};

const changed = <K extends keyof NodeForm>(a: NodeForm, b: NodeForm, ...keys: K[]) =>
  keys.some((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));

/**
 * The fields the user changed. Untouched fields are left out, so opening and
 * saving the form never rewrites a value it only displays (an expiry time,
 * an odd traffic limit, an old currency).
 */
export function patchFrom(initial: NodeForm, form: NodeForm, now = new Date()): NodePatch {
  const patch: NodePatch = {};
  if (changed(initial, form, "name")) patch.name = form.name.trim();
  if (changed(initial, form, "group")) patch.group = form.group.trim();
  if (formatTags(initial.tags) !== formatTags(form.tags)) patch.tags = formatTags(form.tags);
  if (changed(initial, form, "remark")) patch.remark = form.remark;
  if (changed(initial, form, "publicRemark")) patch.public_remark = form.publicRemark;
  if (changed(initial, form, "hidden")) patch.hidden = form.hidden;
  if (changed(initial, form, "priceMode", "price")) {
    patch.price = form.priceMode === "paid" ? Number(form.price) : form.priceMode === "free" ? -1 : 0;
  }
  if (form.priceMode === "paid" && changed(initial, form, "currency")) patch.currency = form.currency.trim();
  if (changed(initial, form, "cycle", "customDays")) patch.billing_cycle = cycleDays(form.cycle, Number(form.customDays));
  if (changed(initial, form, "expiry", "expiryDate")) {
    patch.expired_at =
      form.expiry === "none"
        ? NO_EXPIRY
        : billingExpiryFromDate(form.expiry === "long" ? toDateInputValue(longTermDate(now)) : form.expiryDate);
  }
  if (changed(initial, form, "autoRenewal")) patch.auto_renewal = form.autoRenewal;
  if (changed(initial, form, "trafficLimit", "trafficUnit")) {
    const value = Number(form.trafficLimit) || 0;
    patch.traffic_limit = Math.round(value * (form.trafficUnit === "TB" ? TB : GB));
  }
  if (changed(initial, form, "trafficType")) patch.traffic_limit_type = form.trafficType;
  return patch;
}
