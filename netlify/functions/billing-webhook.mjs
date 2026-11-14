// POST /api/billing-webhook → placeholder for the payment provider's webhooks (new subscription, renewal, cancel, refund).
// It does nothing until a provider is chosen; then: verify the provider's signature (secret in an env var), find the
// member by the buyer's license key / email, and update members/<sha256(key)> with plan, status and expires.
import { json } from './_shared.mjs';
export default async () => json({ error: 'billing provider not connected yet' }, 501);
export const config = { path: '/api/billing-webhook' };
