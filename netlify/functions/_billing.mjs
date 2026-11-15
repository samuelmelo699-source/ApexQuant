// Payment provider hook-up. Nothing is connected yet: the provider is chosen later (Whop is the likely fit for a
// betting-analytics product; Stripe needs prior approval for gambling-adjacent businesses).
// When a provider is picked, fill in verifyWithProvider() so a buyer's license key / email can be checked at sign-in,
// and (optionally) handle the provider's webhooks in billing-webhook.mjs to keep members/<id> in Blobs up to date.
// Until then members are added by hand with POST /api/access/admin (good for friends, testers and comps).
export async function verifyWithProvider(key) {
  const provider = (process.env.BILLING_PROVIDER || '').toLowerCase();
  if (!provider) return null;
  // e.g. provider === 'whop': look the license key up with the provider's API (key in env WHOP_API_KEY) and return
  //   { active: true, plan: 'monthly'|'annual', expires: ISO date or null, source: 'whop', name: '' }
  // e.g. provider === 'stripe': look the customer up by email and check for an active subscription the same way.
  return null;
}
// Called by billing-webhook.mjs only after the provider's signature checked out. Map the provider's event to a member:
// find members/<sha256(license key)> and set plan / status ('active' | 'cancelled') / expires. Stub until a provider is picked.
export async function handleProviderEvent(event) {
  return { handled: false, type: event?.type || event?.action || null };
}
