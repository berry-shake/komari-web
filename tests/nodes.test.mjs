import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addTags,
  compareVersions,
  latestVersion,
  cycleDays,
  cycleKey,
  expiresSoon,
  expiryOf,
  formatTags,
  groupsOf,
  matchesSearch,
  move,
  orderWeights,
  parseTags,
  percent,
  shortAddress,
  priceMode,
  splitTagInput,
} from "../src/components/admin/nodes/model.ts";
import { formFromNode, patchFrom, validate } from "../src/components/admin/nodes/form.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-04T12:00:00+08:00");

test("tags keep their colours through a round trip", () => {
  const tags = parseTags(" 家宽 ;DDNS<green>;;1Gbps<notacolor>; ARM<Orange> ");
  assert.deepEqual(tags, [
    { text: "家宽", color: null },
    { text: "DDNS", color: "green" },
    { text: "1Gbps<notacolor>", color: null },
    { text: "ARM", color: "orange" },
  ]);
  assert.equal(formatTags(tags), "家宽;DDNS<green>;1Gbps<notacolor>;ARM<orange>");
  assert.deepEqual(parseTags(""), []);
  assert.deepEqual(parseTags(undefined), []);
});

test("adding tags skips ones already there and accepts typed separators", () => {
  assert.deepEqual(splitTagInput("a, b；c;; "), ["a", "b", "c"]);
  const tags = addTags(parseTags("CN2<red>"), ["CN2<blue>", "IPLC", "IPLC"]);
  assert.equal(formatTags(tags), "CN2<red>;IPLC");
});

test("billing numbers map to named choices and back", () => {
  assert.equal(priceMode(0), "hidden");
  assert.equal(priceMode(-1), "free");
  assert.equal(priceMode(8.99), "paid");
  assert.equal(cycleKey(30), "monthly");
  assert.equal(cycleKey(31), "monthly");
  assert.equal(cycleKey(365), "annual");
  assert.equal(cycleKey(-1), "once");
  assert.equal(cycleKey(45), "custom");
  assert.equal(cycleKey(0), "none");
  assert.equal(cycleDays("none", 0), 0);
  assert.equal(cycleDays("quarterly", 0), 92);
  assert.equal(cycleDays("once", 0), -1);
  assert.equal(cycleDays("custom", 45), 45);
});

test("expiry reads like the public badges", () => {
  assert.deepEqual(expiryOf("0001-01-01T00:00:00Z", NOW), { kind: "none" });
  assert.deepEqual(expiryOf("", NOW), { kind: "none" });
  assert.deepEqual(expiryOf("2226-12-04T00:00:00+08:00", NOW), { kind: "long" });
  assert.deepEqual(expiryOf(new Date(NOW - 2 * DAY).toISOString(), NOW), { kind: "expired", days: 2 });
  assert.deepEqual(expiryOf(new Date(NOW + 5 * DAY).toISOString(), NOW), { kind: "due", days: 5, tone: "red" });
  assert.deepEqual(expiryOf(new Date(NOW + 12 * DAY).toISOString(), NOW), { kind: "due", days: 12, tone: "orange" });
  assert.deepEqual(expiryOf(new Date(NOW + 200 * DAY).toISOString(), NOW), { kind: "due", days: 200, tone: "green" });
  assert.ok(expiresSoon(new Date(NOW + 12 * DAY).toISOString(), NOW));
  assert.ok(!expiresSoon(new Date(NOW + 20 * DAY).toISOString(), NOW));
  assert.ok(!expiresSoon("0001-01-01T00:00:00Z", NOW));
});

test("search matches every word across fields", () => {
  const node = { name: "HKG.Turin.Mini", ipv4: "203.0.113.24", group: "HK", tags: "CN2<red>;IPLC", remark: "香港 CN2", os: "Debian" };
  assert.ok(matchesSearch(node, ""));
  assert.ok(matchesSearch(node, "turin"));
  assert.ok(matchesSearch(node, "203.0.113"));
  assert.ok(matchesSearch(node, "hk iplc"));
  assert.ok(!matchesSearch(node, "hk ovh"));
  // The colour suffix is not part of the tag text.
  assert.ok(!matchesSearch(node, "red"));
});

test("small helpers", () => {
  assert.deepEqual(groupsOf([{ group: "HK" }, { group: "" }, { group: " US " }, { group: "HK" }, {}]), ["HK", "US"]);
  assert.equal(percent(50, 200), 25);
  assert.equal(percent(300, 200), 100);
  assert.equal(percent(1, 0), null);
  assert.deepEqual(move(["a", "b", "c", "d"], 3, 1), ["a", "d", "b", "c"]);
  assert.deepEqual(orderWeights(["x", "y"]), { x: 0, y: 1 });
  assert.equal(shortAddress("2001:b011:9805:5e42:be24:11ff:fed5:f722"), "2001:b011:…:f722");
  assert.equal(shortAddress("2603:c024:4500:7e00::1a"), "2603:c024:…:1a");
  assert.equal(shortAddress("2001:db8:42::8"), "2001:db8:42::8");
  assert.equal(shortAddress("114.26.127.189"), "114.26.127.189");
  assert.equal(compareVersions("1.2.10", "1.2.9"), 1);
  assert.equal(compareVersions("v1.2.11", "1.2.11"), 0);
  assert.equal(compareVersions("1.2", "1.2.1"), -1);
  assert.equal(compareVersions("dev", "1.0.0"), -1);
  assert.equal(latestVersion([{ version: "1.2.10" }, { version: "" }, { version: "1.2.11" }, { version: "1.2.9" }]), "1.2.11");
  assert.equal(latestVersion([]), "");
});

const node = {
  name: "HKG",
  group: "HK",
  tags: "CN2<red>",
  remark: "",
  public_remark: "香港",
  hidden: false,
  price: 8.99,
  currency: "$",
  billing_cycle: 30,
  expired_at: "2026-12-09T00:00:00+08:00",
  auto_renewal: true,
  traffic_limit: 1099511627776,
  traffic_limit_type: "sum",
};

test("an untouched form changes nothing", () => {
  for (const n of [
    node,
    { ...node, price: 0, billing_cycle: 0, expired_at: "0001-01-01T00:00:00Z", traffic_limit: 123456789, traffic_limit_type: "" },
    { ...node, price: -1, billing_cycle: -1, expired_at: "2226-01-01T00:00:00+08:00", currency: "CHF" },
  ]) {
    const form = formFromNode(n, NOW);
    assert.deepEqual(validate(form), {});
    assert.deepEqual(patchFrom(form, structuredClone(form)), {});
  }
});

test("the form reads stored values into named choices", () => {
  const form = formFromNode(node, NOW);
  assert.equal(form.priceMode, "paid");
  assert.equal(form.price, "8.99");
  assert.equal(form.cycle, "monthly");
  assert.equal(form.expiry, "date");
  assert.equal(form.expiryDate, "2026-12-09");
  assert.equal(form.trafficLimit, "1");
  assert.equal(form.trafficUnit, "TB");
  const unset = formFromNode({ ...node, price: 0, billing_cycle: 45, expired_at: "0001-01-01T00:00:00Z", traffic_limit: 0, traffic_limit_type: "" }, NOW);
  assert.equal(unset.priceMode, "hidden");
  assert.equal(unset.price, "");
  assert.equal(unset.cycle, "custom");
  assert.equal(unset.customDays, "45");
  assert.equal(unset.expiry, "none");
  assert.equal(unset.trafficLimit, "");
  assert.equal(unset.trafficType, "max");
  assert.equal(formFromNode({ ...node, traffic_limit: 500 * 1024 ** 3 }, NOW).trafficLimit, "500");
});

test("changes are sent in the server's terms", () => {
  const initial = formFromNode(node, NOW);
  const edit = (changes) => patchFrom(initial, { ...initial, ...changes }, new Date(NOW));
  assert.deepEqual(edit({ name: " HKG2 ", tags: parseTags("CN2<red>;IPLC") }), { name: "HKG2", tags: "CN2<red>;IPLC" });
  assert.deepEqual(edit({ priceMode: "free" }), { price: -1 });
  assert.deepEqual(edit({ priceMode: "hidden" }), { price: 0 });
  assert.deepEqual(edit({ price: "12", currency: "€" }), { price: 12, currency: "€" });
  assert.deepEqual(edit({ cycle: "custom", customDays: "45" }), { billing_cycle: 45 });
  assert.deepEqual(edit({ cycle: "once" }), { billing_cycle: -1 });
  assert.deepEqual(edit({ expiryDate: "2027-01-31" }), { expired_at: "2027-01-31 23:59:59" });
  assert.deepEqual(edit({ expiry: "none" }), { expired_at: "0001-01-01 00:00:00" });
  assert.match(edit({ expiry: "long" }).expired_at, /^2226-12-04 23:59:59$/);
  assert.deepEqual(edit({ trafficLimit: "500", trafficUnit: "GB" }), { traffic_limit: 500 * 1024 ** 3 });
  assert.deepEqual(edit({ trafficLimit: "" }), { traffic_limit: 0 });
  assert.deepEqual(edit({ hidden: true, autoRenewal: false, trafficType: "max" }), { hidden: true, auto_renewal: false, traffic_limit_type: "max" });
});

test("validation names the fields to fix", () => {
  const initial = formFromNode(node, NOW);
  assert.deepEqual(
    validate({ ...initial, name: " ", price: "0", currency: "", cycle: "custom", customDays: "1.5", expiryDate: "", trafficLimit: "-1" }),
    { name: "error_name", price: "error_price", currency: "error_currency", customDays: "error_days", expiryDate: "error_date", trafficLimit: "error_traffic" },
  );
  // A price is only required when the node is paid.
  assert.deepEqual(validate({ ...initial, priceMode: "free", price: "" }), {});
});
