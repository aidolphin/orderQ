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
  [ROLES.OWNER]: ['owner', 'orders', 'accounting', 'branches'],
  [ROLES.ACCOUNTING]: ['accounting', 'orders'],
};

export const PAGE_LABELS = {
  frontdesk: 'Front Desk',
  kitchen: 'Kitchen',
  owner: 'Dashboard',
  orders: 'Orders',
  accounting: 'Accounting',
  branches: 'Branches',
};

export const PAGE_ICONS = {
  frontdesk: '▦',
  kitchen: '♨',
  owner: '◫',
  orders: '☷',
  accounting: '₨',
  branches: '⌂',
};
