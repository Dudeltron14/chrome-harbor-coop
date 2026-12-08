import type { CorpId, DiskColor, GameModeId } from './types';

export interface ModeDefinition {
  id: GameModeId;
  title: string;
  shortLabel: string;
  subtitle: string;
  roundDurationSec: number | null;
  startingCleanCash: number;
  startingDirtyCash: number;
}

export const MODE_DEFINITIONS: Record<GameModeId, ModeDefinition> = {
  career: {
    id: 'career',
    title: '5-DAY EXTRACTION & FREIGHT CAREER',
    shortLabel: 'CAREER',
    subtitle: 'Build a legit transport & criminal empire across Outskirts & Metro Bay. Pay daily Clean Rent.',
    roundDurationSec: null,
    startingCleanCash: 4500,
    startingDirtyCash: 5000,
  },
  deal: {
    id: 'deal',
    title: 'DEAL // CORPORATE MATCH',
    shortLabel: 'DEAL MATCH',
    subtitle: 'Timed corporate espionage session: call brokers on [P], inspect cases [I], bank disks in Vault.',
    roundDurationSec: 240,
    startingCleanCash: 10000,
    startingDirtyCash: 10000,
  },
  eliminator: {
    id: 'eliminator',
    title: 'ELIMINATOR // PARANOIA',
    shortLabel: 'ELIMINATOR',
    subtitle: 'Hidden roles: Eliminator hunts targets, Protector tracks radar pulses, Civilians survive.',
    roundDurationSec: 180,
    startingCleanCash: 10000,
    startingDirtyCash: 0,
  },
  freeroam: {
    id: 'freeroam',
    title: 'FREE ROAM // SANDBOX',
    shortLabel: 'FREE ROAM',
    subtitle: 'Explore Outskirts, 3 Exit Bridges, Canal Stunt Crossing, Parking Garage Bridge & 5 Hero Interiors.',
    roundDurationSec: null,
    startingCleanCash: 35000,
    startingDirtyCash: 25000,
  },
};

export const WORK_WEEK_RENT: Record<number, number> = {
  1: 3000,
  2: 5500,
  3: 8500,
  4: 12500,
  5: 18000,
};

export const REAL_ESTATE_TIERS: Record<
  1 | 2 | 3,
  { name: string; costClean: number; powerCap: number; maxRacks: number; maxAiFleet: number }
> = {
  1: { name: 'Outskirts Starter Garage', costClean: 0, powerCap: 4, maxRacks: 2, maxAiFleet: 1 },
  2: { name: 'Outskirts Waterfront Depot', costClean: 18000, powerCap: 8, maxRacks: 4, maxAiFleet: 3 },
  3: { name: 'Outskirts Hillside Estate HQ', costClean: 42000, powerCap: 14, maxRacks: 6, maxAiFleet: 5 },
};

export interface ContractTemplate {
  title: string;
  description: string;
  buyerCorp: CorpId;
  desiredDiskColor: DiskColor;
  rewardBonus: number;
  dealSpotId: string;
  brokerPriceCash: number;
}

export const DEAL_CONTRACTS: ContractTemplate[] = [
  {
    title: 'ALLEY DISK ACQUISITION',
    description: 'Meet the Syndicate Broker in Deal Alley (no mask!). Trade $10k (or pass a cloned decoy) for the Red Intel Disk and secure it at Goldmen Vault.',
    buyerCorp: 'goldmen',
    desiredDiskColor: 'red',
    rewardBonus: 16000,
    dealSpotId: 'deal_alley_mid',
    brokerPriceCash: 10000,
  },
  {
    title: 'DOCKYARD DATA HANDOFF',
    description: 'Acquire the Blue Intel Disk at Waterfront Docks via peaceful trade ($10k) or ambush, then escape back to Outskirts or Goldmen Vault.',
    buyerCorp: 'goldmen',
    desiredDiskColor: 'blue',
    rewardBonus: 19000,
    dealSpotId: 'deal_dockyard',
    brokerPriceCash: 10000,
  },
  {
    title: 'GARAGE DECK BLACK-MARKET',
    description: 'Meet on Garage Deck 1 Overlook for the Gold Intel Disk—or cross the Scaffolding Bridge to snatch the rooftop stash!',
    buyerCorp: 'goldmen',
    desiredDiskColor: 'gold',
    rewardBonus: 24000,
    dealSpotId: 'deal_garage_d1',
    brokerPriceCash: 10000,
  },
];

export interface FreightTemplate {
  title: string;
  kind: 'pallet' | 'taxi';
  pickupNodeId: string;
  dropoffNodeId: string;
  payoutClean: number;
}

export const FREIGHT_JOBS: FreightTemplate[] = [
  {
    title: 'East Freight -> Dockyard Pallet Run',
    kind: 'pallet',
    pickupNodeId: 'freight_east_depot',
    dropoffNodeId: 'freight_dock_bay',
    payoutClean: 4200,
  },
  {
    title: 'Outskirts Yard -> East Freight Supply',
    kind: 'pallet',
    pickupNodeId: 'freight_outskirts_yard',
    dropoffNodeId: 'freight_east_depot',
    payoutClean: 4800,
  },
  {
    title: 'Executive Shuttle: Outskirts -> Goldmen Plaza',
    kind: 'taxi',
    pickupNodeId: 'taxi_outskirts',
    dropoffNodeId: 'taxi_goldmen',
    payoutClean: 2600,
  },
  {
    title: 'Executive Shuttle: Docks -> Commercial Strip',
    kind: 'taxi',
    pickupNodeId: 'taxi_docks',
    dropoffNodeId: 'taxi_commercial',
    payoutClean: 2400,
  },
];
