const { getSetting, setSetting } = require('../database-adapter');
const { getSupabaseAdmin, isSupabaseConfigured } = require('../config/supabase');

const USED_KEY = 'receipt_ocr_free_used';
const FREE_LIMIT = 1;
const LOCK_TTL_MS = 10 * 60 * 1000;

const toUsage = (used) => ({
  used,
  limit: FREE_LIMIT,
  remaining: Math.max(FREE_LIMIT - used, 0),
});

const rpc = async (name, params) => {
  const { data, error } = await getSupabaseAdmin().rpc(name, params);
  if (error) throw error;
  return data;
};

const getUsage = async (userId) => {
  if (!isSupabaseConfigured()) {
    const setting = await getSetting(USED_KEY, userId);
    return toUsage(Number(setting?.value) || 0);
  }
  const { data, error } = await getSupabaseAdmin()
    .from('receipt_scan_usage')
    .select('free_scans_used')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return toUsage(data?.free_scans_used ?? 0);
};

const localLocks = new Map();

const reserveLocally = async (userId) => {
  const usage = await getUsage(userId);
  if (usage.used >= FREE_LIMIT) return 'exhausted';
  const lockedAt = localLocks.get(userId);
  if (lockedAt && Date.now() - lockedAt < LOCK_TTL_MS) return 'in_progress';
  localLocks.set(userId, Date.now());
  return 'reserved';
};

const reserveFreeReceiptScan = async (userId) => {
  const status = isSupabaseConfigured()
    ? await rpc('reserve_free_receipt_scan', {
      p_user_id: userId,
      p_limit: FREE_LIMIT,
      p_lock_seconds: LOCK_TTL_MS / 1000,
    })
    : await reserveLocally(userId);
  if (status === 'reserved') return { allowed: true, usage: await getUsage(userId) };
  return {
    allowed: false,
    reason: status === 'exhausted' ? 'exhausted' : 'in_progress',
    usage: await getUsage(userId),
  };
};

const commitFreeReceiptScan = async (userId) => {
  if (isSupabaseConfigured()) {
    const used = await rpc('commit_free_receipt_scan', { p_user_id: userId });
    return used === null ? getUsage(userId) : toUsage(used);
  }
  const usage = await getUsage(userId);
  if (!localLocks.delete(userId)) return usage;
  await setSetting(USED_KEY, String(usage.used + 1), userId);
  return toUsage(usage.used + 1);
};

const releaseFreeReceiptScan = async (userId) => {
  if (isSupabaseConfigured()) {
    await rpc('release_free_receipt_scan', { p_user_id: userId });
  } else {
    localLocks.delete(userId);
  }
};

module.exports = {
  FREE_LIMIT,
  getUsage,
  reserveFreeReceiptScan,
  commitFreeReceiptScan,
  releaseFreeReceiptScan,
};
