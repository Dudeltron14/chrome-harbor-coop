import type { GangId, ItemCategory, ItemKind, UtilityToolId } from './types';

export interface ItemTemplate {
  kind: ItemKind;
  category: ItemCategory;
  label: string;
  value: number;
  colorHex: number;
  ammo?: number;
  /** Short name for HUD messages */
  shortLabel?: string;
  /** Illicit Goods (ADR-015): a bust confiscates these; legit job cargo is kept */
  illicit?: boolean;
  /** Extra fine per item seized in a bust, on top of the heat fine (#44) */
  bustFine?: number;
}

/** Placeholder rival gang identities (real names TBD) — named after ADR-003 districts */
export const GANGS: Record<GangId, { name: string; primary: number; hex: string; suit: number; tie: number }> = {
  pier_rats: { name: 'PIER RATS', primary: 0xf43f5e, hex: '#f43f5e', suit: 0x261d28, tie: 0xf43f5e },
  scrapyard_kings: { name: 'SCRAPYARD KINGS', primary: 0x10b981, hex: '#10b981', suit: 0x192a28, tie: 0x10b981 },
  chrome_alley_crew: { name: 'CHROME ALLEY CREW', primary: 0xf59e0b, hex: '#f59e0b', suit: 0x2a2723, tie: 0xf59e0b },
};

/** Default look for player crews (remote peers + local runner) */
export const PLAYER_CREW_COLORS = { primary: 0x00d4ff, hex: '#00d4ff', suit: 0xece5d3, tie: 0x2fc6c0 };

export const UTILITY_TOOL_SHOP: Record<
  UtilityToolId,
  { label: string; costDirty: number; costClean: number; description: string }
> = {
  mask: {
    label: 'Cyber Mask [X]',
    costDirty: 800,
    costClean: 1000,
    description: 'Conceals identity during street jobs; flags you to Cyber-Precinct patrols in the City.',
  },
  lockpick: {
    label: 'Lockpick Kit',
    costDirty: 1200,
    costClean: 1500,
    description: 'Quietly breaches Tier-1 Chrome Alley apartments & storefronts.',
  },
  keycard: {
    label: 'Cloned Keycard',
    costDirty: 3000,
    costClean: 3500,
    description: 'Bypasses security doors at Synth-Chem Lab & locked stashes.',
  },
  jammer: {
    label: 'Alarm Jammer',
    costDirty: 3800,
    costClean: 4500,
    description: 'Silences Harbor Credit Bank & Lab police alarms during drills.',
  },
  drill: {
    label: 'Thermal Vault Drill',
    costDirty: 5500,
    costClean: 6500,
    description: 'Cracks the Harbor Credit Bank Vault for Heavy Gold Duffels.',
  },
};

export const RACK_CATALOG = {
  money_printer: {
    label: 'Counterfeit Credit Printer',
    costDirty: 4500,
    powerDraw: 2,
    /** Seconds of running day clock per batch: 3 batches of $1,500 per 360 s day pay the $4,500 price back in one day */
    cycleSec: 120,
    yieldDirty: 1500,
  },
  cyber_bench: {
    label: 'Black-Market Cyber Bench',
    costDirty: 5200,
    powerDraw: 2,
    /** One $9,500 crate per 600 s of running day clock (~$5,700 per day): pays back in about one day */
    cycleSec: 600,
    yieldLabel: 'Cyber-Tech Stash Crate',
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
    illicit: true,
    shortLabel: 'Dirty Cash',
  },
  cyber_stash: {
    kind: 'cyber_stash',
    category: 'compact',
    label: 'Cyber-Tech Stash Crate',
    value: 9500,
    colorHex: 0x06b6d4,
    illicit: true,
    bustFine: 1000,
    shortLabel: 'Tech Crate',
  },
  vault_duffel: {
    kind: 'vault_duffel',
    category: 'bulk',
    label: 'Bank Vault Gold Duffel (BULK)',
    value: 26000,
    colorHex: 0xd97706,
    illicit: true,
    bustFine: 2500,
    shortLabel: 'Gold Duffel',
  },
  freight_pallet: {
    kind: 'freight_pallet',
    category: 'bulk',
    label: 'Neon Freight Pallet (BULK)',
    value: 4500,
    colorHex: 0x8b6c42,
    shortLabel: 'Freight Pallet',
  },
  garbage_bag: {
    kind: 'garbage_bag',
    category: 'compact',
    label: 'E-Waste Scrap Bag',
    value: 600,
    colorHex: 0x1e293b,
    shortLabel: 'E-Waste Bag',
  },
  sidearm: {
    kind: 'sidearm',
    category: 'compact',
    label: '9mm Street Sidearm',
    value: 2200,
    colorHex: 0x334155,
    ammo: 12,
    illicit: true,
    bustFine: 750,
    shortLabel: 'Pistol',
  },
};
