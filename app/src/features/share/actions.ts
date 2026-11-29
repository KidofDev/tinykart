/** File actions: export + share sheet, global backup, import from the document picker. */
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

import type { ExportFormat } from '@/services/contracts';
import { exportBackup, ImportError, MIME_TYPES } from '@/services/export';
import { writeCacheFile } from '@/services/export/fs';
import type { Services } from '@/services/registry';
import { useSettingsStore } from '@/stores/settings';

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

const UTI: Record<ExportFormat, string> = {
  csv: 'public.comma-separated-values-text',
  gpx: 'com.topografix.gpx',
  vbo: 'public.plain-text',
  json: 'public.json',
};

async function share(uri: string, mimeType: string, uti: string, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('sharingUnavailable');
  await Sharing.shareAsync(uri, { mimeType, UTI: uti, dialogTitle });
}

export async function exportAndShare(
  s: Services,
  sessionId: string,
  format: ExportFormat,
  dialogTitle: string,
): Promise<ActionResult<string>> {
  try {
    const uri = await s.exporter.exportSession(sessionId, format);
    await share(uri, MIME_TYPES[format], UTI[format], dialogTitle);
    return { ok: true, value: uri };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function shareBackup(s: Services, dialogTitle: string): Promise<ActionResult<string>> {
  try {
    const uri = await exportBackup({ ...s.repos, writeFile: writeCacheFile });
    await share(uri, 'application/json', 'public.json', dialogTitle);
    return { ok: true, value: uri };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function shareImage(uri: string, dialogTitle: string): Promise<ActionResult<string>> {
  try {
    await share(uri, 'image/png', 'public.png', dialogTitle);
    return { ok: true, value: uri };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Picks a file and imports it (session JSON, backup JSON, GPX, VBO, CSV).
 * Resolves `null` when the user cancels; `value` = new session id ('' for a backup without sessions).
 */
export async function pickAndImport(s: Services): Promise<ActionResult<string> | null> {
  const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
  if (res.canceled || !res.assets[0]) return null;
  try {
    const id = await s.importer.importFile(res.assets[0].uri);
    // a backup may carry settings: reload them
    await useSettingsStore.getState().hydrate(s.repos.settings);
    return { ok: true, value: id };
  } catch (e) {
    const code = e instanceof ImportError ? e.code : 'invalid';
    return { ok: false, error: code };
  }
}
