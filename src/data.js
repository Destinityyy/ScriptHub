// Shared Supabase-backed data layer + utility helpers.
export {
  db,
  UPLOAD_MIN_ACCOUNT_DAYS,
  UPLOAD_COOLDOWN_HOURS,
  STAFF_RANKS,
  STAFF_RANKS_BAN
} from './db/database.js';

import { db } from './db/database.js';

export function getUserJoinTimestamp(user) {
  if (!user) return Date.now();
  if (user.authCreatedAt) return new Date(user.authCreatedAt).getTime();
  if (user.joinDateISO) return new Date(user.joinDateISO).getTime();
  if (user.joinDate) {
    const parsed = new Date(user.joinDate).getTime();
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
}

export function getAccountAgeDays(user) {
  const ms = Date.now() - getUserJoinTimestamp(user);
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

export function canUserUpload(user) {
  if (!user) return false;
  if (user.rank !== 'User') return true;
  return Date.now() - getUserJoinTimestamp(user) >= 3 * 60 * 60 * 1000;
}

export function getUploadWaitMessage(user) {
  const cooldownMs = 3 * 60 * 60 * 1000;
  const remainingMs = cooldownMs - (Date.now() - getUserJoinTimestamp(user));
  if (remainingMs <= 0) return null;
  const minutesLeft = Math.ceil(remainingMs / (1000 * 60));
  if (minutesLeft < 60) {
    return `New accounts must wait 3 hours before uploading. You can upload in about ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'}.`;
  }
  const hoursLeft = Math.ceil(minutesLeft / 60);
  return `New accounts must wait 3 hours before uploading. You can upload in about ${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}.`;
}

export function isStaffOrHigher(rank) {
  return ['Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'].includes(rank);
}

export function canBanUsers(rank) {
  return ['Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'].includes(rank);
}

export function isSpecificGameScript(script) {
  if (!script) return false;
  return script.scriptType === 'Specific Game' || script.scriptType === 'Specific';
}

export function getDisplayScriptType(script) {
  if (!script) return 'Universal';
  if (script.scriptType === 'Hub' || script.type === 'Hub') return 'Hub';
  if (isSpecificGameScript(script)) return 'Specific Game';
  if (script.scriptType === 'Universal') return 'Universal';
  return script.scriptType || script.type || 'Universal';
}

export function getScriptThumbnail(script) {
  if (!script) return null;
  if (script.thumbnailUrl) return script.thumbnailUrl;
  if (script.robloxThumbnailUrl) return script.robloxThumbnailUrl;
  return null;
}

async function fetchThumbnailJson(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

async function fetchFromThumbnailApi(baseUrl, path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const data = await fetchThumbnailJson(`${baseUrl}${path}`);
      const item = data?.data?.[0];
      if (item?.imageUrl) return item.imageUrl;
      if (item?.state === 'Pending' && attempt < 2) {
        await new Promise(r => setTimeout(r, 900));
        continue;
      }
    } catch {
      break;
    }
  }
  return null;
}

export async function fetchRobloxThumbnail(placeId) {
  const id = String(placeId).trim().replace(/\D/g, '');
  if (!id) return null;

  const apiBases = [
    'https://thumbnails.roblox.com',
    'https://thumbnails.roproxy.com'
  ];

  for (const base of apiBases) {
    const url = await fetchFromThumbnailApi(
      base,
      `/v1/places/gameicons?placeIds=${id}&size=512x512&format=Png&isCircular=false`
    );
    if (url) return url;
  }

  for (const base of apiBases) {
    try {
      const uniRes = await fetch(`https://apis.roblox.com/universes/v1/places/${id}/universe`);
      if (!uniRes.ok) continue;
      const uniData = await uniRes.json();
      if (!uniData.universeId) continue;
      const url = await fetchFromThumbnailApi(
        base,
        `/v1/games/icons?universeIds=${uniData.universeId}&size=512x512&format=Png&isCircular=false`
      );
      if (url) return url;
    } catch {
      continue;
    }
  }

  return null;
}

export function timeAgo(dateStr) {
  if (!dateStr) return 'Unknown';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}
