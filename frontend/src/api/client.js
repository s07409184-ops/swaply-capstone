const ENV_API = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, '') : '';
export const API_ORIGIN = ENV_API;
export const API_BASE = `${ENV_API}/api/v1`;

export const TYPE_LABELS = {
  sale: 'For Sale',
  swap: 'For Swap',
  giveaway: 'Give Away'
};

export const DEFAULT_IMG =
  'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=700&q=80';

export function resolveImage(path) {
  if (!path) return DEFAULT_IMG;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (path.startsWith('/')) return `${API_ORIGIN}${path}`;
  return path;
}

export function normalizeListing(item) {
  const listingType =
    item.listing_type ||
    (item.type === 'For Swap' ? 'swap' : item.type === 'Give Away' ? 'giveaway' : 'sale');
  return {
    ...item,
    listing_type: listingType,
    type: TYPE_LABELS[listingType] || item.type || 'For Sale',
    image: resolveImage(item.image_path || item.image)
  };
}

export function money(n) {
  return n == null ? 'Free' : `EGP ${Number(n).toLocaleString()}`;
}

export function formatListingPrice(item) {
  if (!item) return 'Free';
  if (item.listing_type === 'giveaway' || item.type === 'Give Away') return 'Free';
  if (item.listing_type === 'swap' || item.type === 'For Swap') return 'Swap';
  return money(item.price);
}

export async function apiRequest(path, opts = {}) {
  const isFormData = opts.body instanceof FormData;
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...opts,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(opts.headers || {})
    }
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
