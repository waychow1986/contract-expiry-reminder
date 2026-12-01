import type { Config } from '../config.js';
import type { Pool } from '../db/pool.js';
import type { Logger } from '../log.js';
import type { Clock } from '../time/clock.js';
import { beijingDate } from '../time/beijing.js';
import { ContractsRepo } from '../repo/contracts-repo.js';

export interface AppContext {
  config: Config;
  pool: Pool;
  clock: Clock;
  logger: Logger;
  contracts: ContractsRepo;
  today(): string;
}

export function createContext(deps: { config: Config; pool: Pool; clock: Clock; logger: Logger }): AppContext {
  return {
    ...deps,
    contracts: new ContractsRepo(deps.pool),
    today: () => beijingDate(deps.clock.now()),
  };
}
