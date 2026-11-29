/**
 * Service container. Screens call `getServices()`; nothing else instantiates services.
 * INTEGRATION (lead): replace `createFakeHub` / `createFakeKartBox` by the hardware
 * implementations from `@/services/gps` and `@/services/ble`.
 */
import { randomUUID } from 'expo-crypto';

import {
  createKartsRepo,
  createSessionsRepo,
  createSettingsRepo,
  createTracksRepo,
  getDatabase,
} from '@/data';
import { createFakeHub, createFakeKartBox } from '@/features/_shim/fakeServices';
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
  const newId = () => randomUUID();
  return {
    hub: createFakeHub(),
    kartbox: createFakeKartBox(),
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
