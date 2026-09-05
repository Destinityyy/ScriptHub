export const PLAN_DEFINITIONS = Object.freeze({
  FREE: { label: 'Free', price: '$0', limits: { projects: 3, scripts: 5, keys: 100, rewardLinks: 1, obfuscations: 5 }, features: { api: true, webhooks: false, rewards: true, keyless: false, virtualization: false, advancedVM: false }, profiles: ['MAXIMUM'] },
  BASIC: { label: 'Basic', price: '$15 / month', limits: { projects: 6, scripts: 15, keys: 1000, rewardLinks: 3, obfuscations: 25 }, features: { api: true, webhooks: true, rewards: true, keyless: false, virtualization: true, advancedVM: false }, profiles: ['MAXIMUM'] },
  PREMIUM: { label: 'Premium', price: '$25 / month', limits: { projects: 15, scripts: 50, keys: 10000, rewardLinks: 10, obfuscations: 100 }, features: { api: true, webhooks: true, rewards: true, keyless: true, virtualization: true, advancedVM: false }, profiles: ['MAXIMUM'] },
  PRO: { label: 'Pro', price: '$40 / month', limits: { projects: 50, scripts: 200, keys: 100000, rewardLinks: 25, obfuscations: 500 }, features: { api: true, webhooks: true, rewards: true, keyless: true, virtualization: true, advancedVM: true }, profiles: ['MAXIMUM'] },
  ENTERPRISE: { label: 'Enterprise', price: 'Custom', limits: { projects: -1, scripts: -1, keys: -1, rewardLinks: -1, obfuscations: -1 }, features: { api: true, webhooks: true, rewards: true, keyless: true, virtualization: true, advancedVM: true }, profiles: ['MAXIMUM'] },
});

export function getPlanDefinition(plan) {
  return PLAN_DEFINITIONS[plan] || PLAN_DEFINITIONS.FREE;
}

export function hasFeature(entitlements, feature) {
  return Boolean(entitlements?.features?.[feature]);
}

export function getLimit(entitlements, limit) {
  return entitlements?.limits?.[limit] ?? PLAN_DEFINITIONS.FREE.limits[limit] ?? 0;
}
