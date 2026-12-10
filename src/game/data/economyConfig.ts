/** Harbor Heat unified Sandbox — static title text + economy tables (rent, real estate, freight jobs). */
export const SANDBOX_INFO = {
  title: "HARBOR HEAT '86",
  subtitle: 'Build your hideout, haul freight, drive a cab, clean up the streets, or pull a heist.',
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
  {
    name: string;
    costClean: number;
    powerCap: number;
    maxRacks: number;
    maxAiFleet: number;
    /** Hidden Storage (#45): stashed dirty cash up to this much is hidden from raids */
    hiddenCash: number;
    /** Hidden Storage (#45): illicit items you can hide at the hideout */
    hiddenSlots: number;
  }
> = {
  1: { name: 'Outskirts Starter Garage', costClean: 0, powerCap: 4, maxRacks: 2, maxAiFleet: 1, hiddenCash: 10000, hiddenSlots: 2 },
  2: { name: 'Outskirts Waterfront Depot', costClean: 18000, powerCap: 8, maxRacks: 4, maxAiFleet: 3, hiddenCash: 40000, hiddenSlots: 4 },
  3: { name: 'Outskirts Hillside Estate HQ', costClean: 42000, powerCap: 14, maxRacks: 6, maxAiFleet: 5, hiddenCash: 120000, hiddenSlots: 8 },
};

export interface FreightTemplate {
  title: string;
  kind: 'pallet' | 'taxi';
  pickupNodeId: string;
  dropoffNodeId: string;
  payoutClean: number;
}

export const FREIGHT_JOBS: FreightTemplate[] = [
  {
    title: 'East Freight -> Neon Pier Pallet Run',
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
    title: 'Night-Cab: Outskirts -> Harbor Credit Plaza',
    kind: 'taxi',
    pickupNodeId: 'taxi_outskirts',
    dropoffNodeId: 'taxi_credit',
    payoutClean: 2600,
  },
  {
    title: 'Night-Cab: Neon Pier -> Chrome Alley',
    kind: 'taxi',
    pickupNodeId: 'taxi_docks',
    dropoffNodeId: 'taxi_commercial',
    payoutClean: 2400,
  },
];
