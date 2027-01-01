// Supabase project values (Dashboard > Project Settings > API).
// The publishable key is safe in the browser: Row Level Security in
// schema.sql is what protects the data. NEVER put the secret/service_role key here.
window.APP_CONFIG = {
  SUPABASE_URL: "https://mbuffpxwpteneedsmoqy.supabase.co",
  // Publishable key (safe in the browser, protected by Row Level Security)
  SUPABASE_ANON_KEY: "sb_publishable_Q07ctgDehzUYKxtZYC9Fag_CNEcv7Gu",
};

// Length of the email code (Supabase > Authentication > Emails > "Email OTP length"). Boxes adapt on paste anyway.
window.OTP_LENGTH = 6;
