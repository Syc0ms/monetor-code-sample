const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const LOCK_SECONDS = 600;
let rows;
let now;

const fakeSupabase = {
  rpc: async (name, params) => {
    const row = rows.get(params.p_user_id);
    if (name === "reserve_free_receipt_scan") {
      const current = row ?? { free_scans_used: 0, reserved_at: null };
      rows.set(params.p_user_id, current);
      const stale = current.reserved_at === null || current.reserved_at < now - params.p_lock_seconds * 1000;
      if (current.free_scans_used < params.p_limit && stale) {
        current.reserved_at = now;
        return { data: "reserved", error: null };
      }
      return { data: current.free_scans_used >= params.p_limit ? "exhausted" : "in_progress", error: null };
    }
    if (name === "commit_free_receipt_scan") {
      if (row?.reserved_at == null) return { data: null, error: null };
      row.free_scans_used += 1;
      row.reserved_at = null;
      return { data: row.free_scans_used, error: null };
    }
    if (name === "release_free_receipt_scan") {
      if (row) row.reserved_at = null;
      return { data: null, error: null };
    }
    throw new Error(`unexpected rpc ${name}`);
  },
  from: () => ({
    select: () => ({
      eq: (_column, userId) => ({
        maybeSingle: async () => ({ data: rows.get(userId) ?? null, error: null }),
      }),
    }),
  }),
};

const supabasePath = require.resolve("../config/supabase");
require.cache[supabasePath] = {
  id: supabasePath,
  filename: supabasePath,
  loaded: true,
  exports: { isSupabaseConfigured: () => true, getSupabaseAdmin: () => fakeSupabase },
};
const adapterPath = require.resolve("../database-adapter");
require.cache[adapterPath] = {
  id: adapterPath,
  filename: adapterPath,
  loaded: true,
  exports: {
    getSetting: async () => { throw new Error("settings must not be used for quota"); },
    setSetting: async () => { throw new Error("settings must not be used for quota"); },
  },
};

const {
  commitFreeReceiptScan,
  getUsage,
  releaseFreeReceiptScan,
  reserveFreeReceiptScan,
} = require("../services/receiptQuota");

beforeEach(() => {
  rows = new Map();
  now = Date.now();
});

test("a fresh account gets exactly one successful free scan", async () => {
  const first = await reserveFreeReceiptScan("user-a");
  assert.equal(first.allowed, true);
  const usage = await commitFreeReceiptScan("user-a");
  assert.deepEqual(usage, { used: 1, limit: 1, remaining: 0 });

  const second = await reserveFreeReceiptScan("user-a");
  assert.equal(second.allowed, false);
  assert.equal(second.reason, "exhausted");
});

test("concurrent requests cannot both reserve the free scan", async () => {
  const results = await Promise.all([
    reserveFreeReceiptScan("user-b"),
    reserveFreeReceiptScan("user-b"),
    reserveFreeReceiptScan("user-b"),
  ]);
  assert.equal(results.filter((result) => result.allowed).length, 1);
  assert.ok(results.filter((result) => !result.allowed).every((result) => result.reason === "in_progress"));
});

test("a failed scan releases the reservation without consuming the quota", async () => {
  assert.equal((await reserveFreeReceiptScan("user-c")).allowed, true);
  await releaseFreeReceiptScan("user-c");
  assert.deepEqual(await getUsage("user-c"), { used: 0, limit: 1, remaining: 1 });
  assert.equal((await reserveFreeReceiptScan("user-c")).allowed, true);
});

test("an abandoned reservation expires so the account is not locked forever", async () => {
  assert.equal((await reserveFreeReceiptScan("user-d")).allowed, true);
  assert.equal((await reserveFreeReceiptScan("user-d")).reason, "in_progress");
  now += (LOCK_SECONDS + 1) * 1000;
  assert.equal((await reserveFreeReceiptScan("user-d")).allowed, true);
});

test("commit without a reservation does not grant or consume scans", async () => {
  await commitFreeReceiptScan("user-e");
  assert.deepEqual(await getUsage("user-e"), { used: 0, limit: 1, remaining: 1 });
});
