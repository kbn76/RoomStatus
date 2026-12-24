import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_ANON_KEY } = import.meta.env;

export const configError = !SUPABASE_URL || !SUPABASE_ANON_KEY
  ? 'Set SUPABASE_URL and SUPABASE_ANON_KEY in web/.env.'
  : null;

export const supabase = configError
  ? null
  : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });