import { createNorthExchange } from './northExchange';

/**
 * Harbor City: the game's one map (#176). `createNorthExchange()` builds it on top of the original town in
 * `cityConfig.ts` (the foundation layer); nothing loads that foundation on its own any more.
 */
export const HARBOR_CITY = createNorthExchange();
