import type { CorpId, DiskColor, ItemCategory, ItemKind, UtilityToolId } from './types';

export interface ItemTemplate {
  kind: ItemKind;
  category: ItemCategory;
  label: string;
  value: number;
  diskColor?: DiskColor;
  colorHex: number;
  ammo?: number;
}

export const BRIEFCASE_CAPACITY = 3;

export const DISK_COLOR_HEX: Record<DiskColor, number> = {
  red: 0xe63946,
  blue: 0x3b82f6,
  gold: 0xf5b700,
  emerald: 0x10b981,
};

export const CORP_COLORS: Record<CorpId, { name: string; primary: number; hex: string; suit: number; tie: number }> = {
  goldmen: { name: 'GOLDMEN', primary: 0xe6b43c, hex: '#e6b43c', suit: 0x26262a, tie: 0xe6b43c },
  monsota: { name: 'MONSOTA', primary: 0xd94343, hex: '#d94343', suit: 0x232024, tie: 0xd94343 },
  oxs: { name: 'OXS TECH', primary: 0x26b5c4, hex: '#26b5c4', suit: 0x1f2830, tie: 0x26b5c4 },
  syndicate: { name: 'SYNDICATE', primary: 0x9ca3af, hex: '#9ca3af', suit: 0x35373c, tie: 0xd1d5db },
};

export const UTILITY_TOOL_SHOP: Record<
  UtilityToolId,
  { label: string; costDirty: number; costClean: number; description: string }
> = {
  mask: {
    label: 'Ski Mask [X]',
    costDirty: 800,
    costClean: 1000,
    description: 'Hides Faction Trust on unscheduled crimes; flags Criminal to Police in City.',
  },
  lockpick: {
    label: 'Lockpick Kit',
    costDirty: 1200,
    costClean: 1500,
    description: 'Quietly breaches Tier-1 Commercial Strip apartments & offices.',
  },
  keycard: {
    label: 'Cloned Keycard',
    costDirty: 3000,
    costClean: 3500,
    description: 'Bypasses security doors at SynChem Industrial Lab & Deal Rooms.',
  },
  jammer: {
    label: 'Alarm Jammer',
    costDirty: 3800,
    costClean: 4500,
    description: 'Silences Bank Vault & Lab police alarms during drills.',
  },
  drill: {
    label: 'Thermal Vault Drill',
    costDirty: 5500,
    costClean: 6500,
    description: 'Cracks the Clearing House Bank Vault for Heavy Gold Duffels.',
  },
};

export const RACK_CATALOG = {
  money_printer: {
    label: 'Counterfeit Money Printer',
    costDirty: 4500,
    powerDraw: 2,
    cycleSec: 28,
    yieldDirty: 3500,
  },
  disk_cloner: {
    label: 'Intel Disk Cloner',
    costDirty: 5200,
    powerDraw: 2,
    cycleSec: 32,
    yieldLabel: 'Forged Decoy Disk',
  },
  power_cooler: {
    label: 'Power Splitter & Cooler',
    costClean: 3200,
    powerAdd: 4,
  },
};

export const ITEM_TEMPLATES: Record<string, ItemTemplate> = {
  cash_dirty: {
    kind: 'cash_dirty',
    category: 'compact',
    label: '$5,000 Dirty Cash',
    value: 5000,
    colorHex: 0x2f855a,
  },
  cash_clean: {
    kind: 'cash_clean',
    category: 'compact',
    label: '$3,000 Clean Cash',
    value: 3000,
    colorHex: 0x10b981,
  },
  gps_cash: {
    kind: 'gps_cash',
    category: 'compact',
    label: 'GPS-Tracked Cash ($6,000)',
    value: 6000,
    colorHex: 0xef4444,
  },
  fake_cash: {
    kind: 'fake_cash',
    category: 'compact',
    label: 'Fake Paper Stack',
    value: 0,
    colorHex: 0x9ca3af,
  },
  briefcase: {
    kind: 'briefcase',
    category: 'compact',
    label: 'Corp Briefcase',
    value: 500,
    colorHex: 0x2b241f,
  },
  disk_red: {
    kind: 'disk',
    category: 'compact',
    label: 'Red Intel Disk',
    value: 12000,
    diskColor: 'red',
    colorHex: DISK_COLOR_HEX.red,
  },
  disk_blue: {
    kind: 'disk',
    category: 'compact',
    label: 'Blue Intel Disk',
    value: 12000,
    diskColor: 'blue',
    colorHex: DISK_COLOR_HEX.blue,
  },
  disk_gold: {
    kind: 'disk',
    category: 'compact',
    label: 'Gold Intel Disk',
    value: 20000,
    diskColor: 'gold',
    colorHex: DISK_COLOR_HEX.gold,
  },
  disk_emerald: {
    kind: 'disk',
    category: 'compact',
    label: 'Emerald Intel Disk',
    value: 16000,
    diskColor: 'emerald',
    colorHex: DISK_COLOR_HEX.emerald,
  },
  decoy_disk: {
    kind: 'decoy_disk',
    category: 'compact',
    label: 'Cloned Decoy Disk',
    value: 0,
    diskColor: 'red',
    colorHex: 0xf43f5e,
  },
  vault_duffel: {
    kind: 'vault_duffel',
    category: 'bulk',
    label: 'Bank Vault Gold Duffel (BULK)',
    value: 26000,
    colorHex: 0xd97706,
  },
  freight_pallet: {
    kind: 'freight_pallet',
    category: 'bulk',
    label: 'Commercial Freight Pallet (BULK)',
    value: 4500,
    colorHex: 0x8b6c42,
  },
  garbage_bag: {
    kind: 'garbage_bag',
    category: 'compact',
    label: 'Community Garbage Bag',
    value: 600,
    colorHex: 0x1e293b,
  },
  sidearm: {
    kind: 'sidearm',
    category: 'compact',
    label: '9mm Executive Pistol',
    value: 2200,
    colorHex: 0x334155,
    ammo: 12,
  },
};
