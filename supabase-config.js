// Public browser configuration only. Never put the service-role key here.
window.SUPABASE_URL = 'https://YOUR_PROJECT_REF.supabase.co';
window.SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY';
if (window.SUPABASE_URL.includes('YOUR_PROJECT_REF') || window.SUPABASE_ANON_KEY.startsWith('YOUR_')) {
  console.warn('Configure supabase-config.js with your Supabase project URL and anon/public key.');
}
