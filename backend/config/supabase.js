module.exports = {
  isSupabaseConfigured: () => false,
  getSupabaseAdmin: () => { throw new Error('Supabase client is not part of this sample'); },
};
