export const PLAN_DEFINITIONS = Object.freeze({
  FREE: { label: 'Free', price: '$0', limits: { projects: 1, scripts: 1, keys: 25 }, features: { api: false, webhooks: false, rewards: false, keyless: false, virtualization: false, advancedVM: false }, profiles: ['LIGHT'] },
  BASIC: { label: 'Basic', price: '$15 / month', limits: { projects: 1, scripts: 2, keys: 200 }, features: { api: true, webhooks: true, rewards: true, keyless: false, virtualization: false, advancedVM: false }, profiles: ['LIGHT', 'BALANCED'] },
  PREMIUM: { label: 'Premium', price: '$25 / month', limits: { projects: 3, scripts: 8, keys: 1000 }, features: { api: true, webhooks: true, rewards: true, keyless: true, virtualization: true, advancedVM: false }, profiles: ['LIGHT', 'BALANCED', 'STRONG', 'VIRTUALIZED'] },
  PRO: { label: 'Pro', price: '$40 / month', limits: { projects: 6, scripts: 18, keys: 10000 }, features: { api: true, webhooks: true, rewards: true, keyless: true, virtualization: true, advancedVM: true }, profiles: ['LIGHT', 'BALANCED', 'STRONG', 'MAXIMUM', 'VIRTUALIZED', 'CUSTOM'] },
  ENTERPRISE: { label: 'Enterprise', price: 'Custom', limits: { projects: -1, scripts: -1, keys: -1 }, features: { api: true, webhooks: true, rewards: true, keyless: true, virtualization: true, advancedVM: true }, profiles: ['LIGHT', 'BALANCED', 'STRONG', 'MAXIMUM', 'VIRTUALIZED', 'CUSTOM'] },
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
