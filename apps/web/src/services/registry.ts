import { competitionServices } from '../adapters/http/competition';
import type { Services } from './types';

/**
 * The only place that decides which adapter backs each service. When a backend module lands, add its
 * HTTP adapter under adapters/http and swap the line here. UI code never imports an adapter directly.
 */
export function createServices(): Services {
  return {
    ...competitionServices(),
  };
}
