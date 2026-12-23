export const APP_NAME = 'ROMS';
export const STORAGE_KEY = 'roms_pwa_data';
export const SESSION_KEY = 'roms_session';
export const SCHEMA_VERSION = 2;

export const ROLES = {
  FRONT_DESK: 'Front Desk',
  KITCHEN: 'Kitchen',
  OWNER: 'Owner',
  ACCOUNTING: 'Accounting',
};

export const ORDER_STATUS = {
  NEW: 'New',
  PREPARING: 'Preparing',
  READY: 'Ready',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const ROLE_PAGES = {
  [ROLES.FRONT_DESK]: ['frontdesk', 'orders'],
  [ROLES.KITCHEN]: ['kitchen'],
  [ROLES.OWNER]: ['owner', 'orders', 'accounting', 'branches', 'admin'],
  [ROLES.ACCOUNTING]: ['accounting', 'orders'],
};

export const PAGE_LABELS = {
  frontdesk: 'Front Desk',
  kitchen: 'Kitchen',
  owner: 'Dashboard',
  orders: 'Orders',
  accounting: 'Accounting',
  branches: 'Branches',
  admin: 'Admin',
};

export const PAGE_ICONS = {
  frontdesk: '▦',
  kitchen: '♨',
  owner: '◫',
  orders: '☷',
  accounting: '₨',
  branches: '⌂',
  admin: '⚙',
};

export const NAV_ICONS = {
  frontdesk: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="10" width="20" height="10" rx="1.2"/><line x1="7" y1="15" x2="17" y2="15"/><circle cx="6" cy="15" r="1"/><circle cx="18" cy="15" r="1"/></svg>`,
  kitchen: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="14" rx="1.2"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="12" y1="6" x2="12" y2="20"/><circle cx="8" cy="10" r="1"/><circle cx="16" cy="10" r="1"/></svg>`,
  owner: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><circle cx="12" cy="12" r="2"/></svg>`,
  orders: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="8" height="18" rx="1.2"/><line x1="5" y1="7" x2="8" y2="7"/><line x1="5" y1="11" x2="7" y2="11"/><line x1="5" y1="15" x2="6" y2="15"/></svg>`,
  accounting: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><rect x="8" y="10" width="8" height="4" rx="1"/></svg>`,
  branches: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="7" width="16" height="13" rx="1.2"/><line x1="8" y1="7" x2="8" y2="20"/><line x1="12" y1="7" x2="12" y2="20"/><line x1="16" y1="7" x2="16" y2="20"/></svg>`,
  admin: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z"/><circle cx="12" cy="12" r="2"/></svg>`,
};
