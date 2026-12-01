/**
 * Service container. Screens call `getServices()`; nothing else instantiates services.
 * Hardware: app-wide LocationHub (KartBox + phone fallback + replay for the simulator) and
 * KartBox client singletons from `@/services/gps` / `@/services/ble`.
 */
import { getRandomBytes } from 'expo-crypto';

import {
  createKartsRepo,
  createSessionsRepo,
  createSettingsRepo,
  createTracksRepo,
  getDatabase,
} from '@/data';
import { uuidv7 } from '@/lib/uuidv7';
import { getKartBoxClient } from '@/services/ble';
import { getLocationHub } from '@/services/gps';
import { createExporter, createImporter, type ExtendedImporter } from '@/services/export';
import { readTextFile, writeCacheFile } from '@/services/export/fs';

import type {
  Exporter,
  KartBoxClient,
  KartsRepo,
  LocationHub,
  SessionsRepo,
  SettingsRepo,
  TracksRepo,
} from './contracts';

export interface Repos {
  tracks: TracksRepo;
  sessions: SessionsRepo;
  karts: KartsRepo;
  settings: SettingsRepo;
}

export interface Services {
  hub: LocationHub;
  kartbox: KartBoxClient;
  repos: Repos;
  exporter: Exporter;
  importer: ExtendedImporter;
  newId: () => string;
}

export function createDefaultServices(): Services {
  const repos: Repos = {
    tracks: createTracksRepo(getDatabase),
    sessions: createSessionsRepo(getDatabase),
    karts: createKartsRepo(getDatabase),
    settings: createSettingsRepo(getDatabase),
  };
  const newId = () => uuidv7(getRandomBytes);
  return {
    hub: getLocationHub(),
    kartbox: getKartBoxClient(),
    repos,
    exporter: createExporter({ ...repos, writeFile: writeCacheFile }),
    importer: createImporter({ ...repos, readFile: readTextFile, newId }),
    newId,
  };
}

let current: Services | null = null;

export function getServices(): Services {
  if (!current) current = createDefaultServices();
  return current;
}

/** Tests / integration: inject services (pass null to reset to defaults on next get). */
export function setServices(s: Services | null): void {
  current = s;
}
