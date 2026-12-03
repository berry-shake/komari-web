import { test } from "node:test";
import assert from "node:assert/strict";
import { countStatuses, lastRun, sourceIssues, statusOrder, usableAddress } from "../src/components/admin/ddns/status.ts";
import { intervalError, normalizeRecordName, validateRecord } from "../src/components/admin/ddns/validate.ts";
import { formatRelative } from "../src/components/admin/ddns/format.ts";

test("status counts cover every status and list problems first", () => {
  const counts = countStatuses([{ status: "ok" }, { status: "error" }, { status: "ok" }, { status: "no_source" }]);
  assert.deepEqual(counts, { error: 1, no_source: 1, pending: 0, updated: 0, ok: 2 });
  assert.deepEqual(statusOrder.slice(0, 2), ["error", "no_source"]);
});

test("the last run is the latest record check", () => {
  assert.equal(lastRun([]), null);
  assert.equal(
    lastRun([
      { last_checked_at: "2026-12-03T05:00:00Z" },
      { last_checked_at: null },
      { last_checked_at: "2026-12-03T05:10:00Z" },
    ]),
    "2026-12-03T05:10:00Z",
  );
});

test("addresses follow the server's public unicast rule", () => {
  for (const ip of ["114.26.127.189", "8.8.8.8", "240.0.0.1", "0.1.2.3"]) assert.ok(usableAddress(ip, "A"), ip);
  for (const ip of ["", "10.0.0.1", "172.16.5.4", "192.168.1.1", "100.64.0.1", "127.0.0.1", "169.254.1.1", "224.0.0.1", "0.0.0.0", "255.255.255.255", "1.2.3", "2001:db8::1"])
    assert.ok(!usableAddress(ip, "A"), ip);
  for (const ip of ["2001:b011:9805:5e42:be24:11ff:fed5:f722", "2606:4700:4700::1111"]) assert.ok(usableAddress(ip, "AAAA"), ip);
  for (const ip of ["::", "::1", "fd00::1", "fc12::1", "fe80::1", "ff02::1", "::ffff:8.8.8.8", "fe80::1%eth0", "8.8.8.8"])
    assert.ok(!usableAddress(ip, "AAAA"), ip);
});

test("source issues explain each node that cannot supply an address", () => {
  const nodes = [
    { uuid: "a", name: "HiNet", online: true, ipv4: "114.26.127.189", ipv6: "2001:b011::1" },
    { uuid: "b", name: "FnOS", online: false, ipv4: "203.0.113.62", ipv6: "" },
    { uuid: "c", name: "HKG", online: true, ipv4: "203.0.113.24", ipv6: "" },
    { uuid: "d", name: "LAN", online: true, ipv4: "192.168.1.9", ipv6: "" },
  ];
  assert.deepEqual(sourceIssues({ source_node: ["b", "c", "gone-node-id"], record_type: "AAAA" }, nodes), [
    { name: "FnOS", reason: "offline" },
    { name: "HKG", reason: "no_address" },
    { name: "gone-nod", reason: "deleted" },
  ]);
  assert.deepEqual(sourceIssues({ source_node: ["d", "a"], record_type: "A" }, nodes), [{ name: "LAN", reason: "no_address" }]);
});

const draft = (patch) => ({
  record_name: "home.example.com",
  record_type: "A",
  zone_id: "",
  source_node: ["a"],
  ttl: 60,
  proxied: false,
  comment: "",
  api_token: "",
  clear_api_token: false,
  ...patch,
});

test("record validation mirrors the server's rules", () => {
  assert.deepEqual(validateRecord(draft({})), {});
  assert.deepEqual(validateRecord(draft({ record_name: " Home.Example.COM. ", zone_id: "4F0C9A1E7B2D4C6F8E1A3B5C7D9E0F12" })), {});
  assert.deepEqual(validateRecord(draft({ record_name: "*.example.com" })), {});
  assert.deepEqual(validateRecord(draft({ record_name: "中文.example.com" })), {}, "the server converts IDN names");
  assert.equal(validateRecord(draft({ record_name: " " })).record_name, "ddns.error_name_required");
  assert.equal(validateRecord(draft({ record_name: "localhost" })).record_name, "ddns.error_name_incomplete");
  assert.equal(validateRecord(draft({ record_name: "bad_label.example.com" })).record_name, "ddns.error_name_format");
  assert.equal(validateRecord(draft({ record_name: "-x.example.com" })).record_name, "ddns.error_name_format");
  assert.equal(validateRecord(draft({ zone_id: "abc" })).zone_id, "ddns.error_zone");
  assert.equal(validateRecord(draft({ source_node: [] })).source_node, "ddns.error_sources_required");
  assert.equal(validateRecord(draft({ source_node: Array.from({ length: 33 }, (_, i) => String(i)) })).source_node, "ddns.error_sources_limit");
  assert.equal(validateRecord(draft({ comment: "备".repeat(334) })).comment, "ddns.error_comment", "1002 bytes");
  assert.deepEqual(validateRecord(draft({ comment: "备".repeat(333) })), {}, "999 bytes");
  assert.equal(validateRecord(draft({ api_token: "a\nb" })).api_token, "ddns.error_token");
  assert.equal(validateRecord(draft({ ttl: 30 })).ttl, "ddns.error_ttl");
  assert.deepEqual(validateRecord(draft({ ttl: 30, proxied: true })), {}, "proxied records use automatic TTL");
  assert.equal(normalizeRecordName(" Home.Example.com. "), "home.example.com");
});

test("interval validation accepts whole minutes from 1 to 1440", () => {
  for (const v of [1, 5, 1440]) assert.equal(intervalError(v), undefined);
  for (const v of [0, 1441, 2.5, Number.NaN]) assert.equal(intervalError(v), "ddns.error_interval");
});

test("relative times stay short within a day", () => {
  const now = Date.parse("2026-12-03T05:30:00Z");
  assert.equal(formatRelative(null, "en", now), null);
  assert.equal(formatRelative("2026-12-03T05:28:00Z", "en", now), "2 minutes ago");
  assert.equal(formatRelative("2026-12-03T02:30:00Z", "en", now), "3 hours ago");
  assert.equal(formatRelative("2026-12-03T05:30:20Z", "en", now), "this minute");
  assert.equal(formatRelative("2026-12-03T05:30:20Z", "en", now, "just now"), "just now");
  assert.match(formatRelative("2026-11-20T03:10:00Z", "en", now), /11\/20/);
  assert.match(formatRelative("2025-10-28T19:48:32Z", "en", now), /2025/);
});
