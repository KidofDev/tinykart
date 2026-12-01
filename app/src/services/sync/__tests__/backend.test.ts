/** Supabase transport: RPC names/arguments (DATA_MODEL §3.2), Storage paths, export function. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { classifySyncError, createSupabaseSyncBackend, toRemote } from '../backend';
import type { PushRecord } from '../local';

const ok = <T>(data: T) => Promise.resolve({ data, error: null });

function make(over: Record<string, unknown> = {}) {
  const upload = jest.fn(() => ok({ path: 'x' }));
  const download = jest.fn(() => ok(new Blob([new Uint8Array([1, 2, 3])])));
  const client = {
    rpc: jest.fn(() => ok(null)),
    functions: { invoke: jest.fn(() => ok({ format: 'chrono-karting-export', tables: {} })) },
    storage: { from: jest.fn(() => ({ upload, download })) },
    auth: {
      getSession: jest.fn(() => ok({ session: { user: { id: 'u1' } } })),
      getUser: jest.fn(() => ok({ user: null })),
    },
    from: jest.fn(() => ({ select: jest.fn(() => ok([])) })),
    ...over,
  };
  return {
    client,
    upload,
    download,
    backend: createSupabaseSyncBackend(client as unknown as SupabaseClient),
  };
}

const rec = (id: string): PushRecord => ({
  entity: 'kart',
  id,
  payload: { id, name: 'K' },
  updatedAt: 5,
  deletedAt: null,
  label: 'K',
});

describe('supabase sync backend', () => {
  it('pushBatch sends sync_push with snake_case fields and maps the per-element statuses', async () => {
    const { client, backend } = make();
    client.rpc.mockImplementationOnce((() =>
      ok([
        { entity: 'kart', id: 'a', status: 'applied', server_updated_at: 't' },
        { entity: 'kart', id: 'b', status: 'rejected', error: 'invalid' },
      ])) as never);
    const res = await backend.pushBatch([rec('a'), rec('b')]);
    expect(client.rpc).toHaveBeenCalledWith('sync_push', {
      p_changes: [
        {
          entity: 'kart',
          id: 'a',
          updated_at: 5,
          deleted_at: null,
          payload: { id: 'a', name: 'K' },
        },
        {
          entity: 'kart',
          id: 'b',
          updated_at: 5,
          deleted_at: null,
          payload: { id: 'b', name: 'K' },
        },
      ],
    });
    expect(res).toEqual([
      { status: 'applied', error: undefined },
      { status: 'rejected', error: 'invalid' },
    ]);
  });

  it('pushBatch treats a missing or mismatched answer as rejected', async () => {
    const { client, backend } = make();
    client.rpc.mockImplementationOnce((() =>
      ok([{ entity: 'kart', id: 'zzz', status: 'applied' }])) as never);
    expect(await backend.pushBatch([rec('a'), rec('b')])).toEqual([
      { status: 'rejected', error: 'invalid' },
      { status: 'rejected', error: 'invalid' },
    ]);
  });

  it('pull sends the cursors and converts the answer, ignoring unknown entities', async () => {
    const { client, backend } = make();
    client.rpc.mockImplementationOnce((() =>
      ok({
        changes: [
          {
            entity: 'profile',
            id: 'me',
            updated_at: 9,
            deleted_at: null,
            server_updated_at: 's1',
            data: { firstName: 'Léa' },
          },
          {
            entity: 'mystery',
            id: 'x',
            updated_at: 1,
            deleted_at: null,
            server_updated_at: 's2',
            data: {},
          },
          {
            entity: 'kart',
            id: 'k',
            updated_at: '10',
            deleted_at: '12',
            server_updated_at: 's3',
            data: {},
          },
        ],
        cursors: { kart: { at: 's3', id: 'k' } },
        has_more: true,
        reset_required: false,
      })) as never);
    const page = await backend.pull({ kart: { at: 's0', id: 'a' } }, 500);
    expect(client.rpc).toHaveBeenCalledWith('sync_pull', {
      p_cursors: { kart: { at: 's0', id: 'a' } },
      p_limit: 500,
    });
    expect(page.hasMore).toBe(true);
    expect(page.changes.map((c) => [c.entity, c.id, c.updatedAt, c.deletedAt])).toEqual([
      ['profile', 'me', 9, null],
      ['kart', 'k', 10, 12],
    ]);
  });

  it('uploads the trace under <uid>/<session>.ckt, attaches it and downloads by path', async () => {
    const { client, backend, upload, download } = make();
    await backend.uploadTrace('s1', new Uint8Array([9]));
    expect(client.storage.from).toHaveBeenCalledWith('traces');
    expect(upload).toHaveBeenCalledWith('u1/s1.ckt', expect.any(Uint8Array), {
      contentType: 'application/octet-stream',
      upsert: true,
    });
    await backend.attachTrace({
      sessionId: 's1',
      sha256: 'ab',
      bytes: 1,
      fixCount: 3,
      imuCount: 0,
    });
    expect(client.rpc).toHaveBeenCalledWith('attach_trace', {
      p_session_id: 's1',
      p_sha256: 'ab',
      p_bytes: 1,
      p_fix_count: 3,
      p_imu_count: 0,
      p_format: 'ckt1',
    });
    expect(Array.from(await backend.downloadTrace('u1/s1.ckt'))).toEqual([1, 2, 3]);
    expect(download).toHaveBeenCalledWith('u1/s1.ckt');
  });

  it('exportAll uses the export-data function, falls back to the tables on 404', async () => {
    const a = make();
    expect(await a.backend.exportAll()).toMatchObject({ format: 'chrono-karting-export' });
    expect(a.client.functions.invoke).toHaveBeenCalledWith('export-data', {
      body: { traceLinks: true },
    });

    const b = make();
    b.client.functions.invoke.mockImplementationOnce((() =>
      Promise.resolve({
        data: null,
        error: { name: 'FunctionsHttpError', context: { status: 404 } },
      })) as never);
    const out = await b.backend.exportAll();
    expect(Object.keys(out)).toEqual(
      expect.arrayContaining(['profiles', 'sessions', 'devices', 'account']),
    );

    const c = make();
    c.client.functions.invoke.mockImplementationOnce((() =>
      Promise.resolve({
        data: null,
        error: {
          name: 'FunctionsFetchError',
          message: 'Failed to send a request to the Edge Function',
        },
      })) as never);
    await expect(c.backend.exportAll()).rejects.toMatchObject({ kind: 'network' });
  });

  it('classifies errors', () => {
    expect(classifySyncError(new TypeError('Network request failed')).kind).toBe('network');
    expect(classifySyncError({ code: 'PGRST301', message: 'JWT expired' }).kind).toBe('auth');
    expect(classifySyncError({ message: 'trace_missing' }).kind).toBe('server');
    expect(
      toRemote({
        entity: 'x',
        id: '1',
        updated_at: 1,
        deleted_at: null,
        server_updated_at: 's',
        data: {},
      }),
    ).toBeNull();
  });
});
