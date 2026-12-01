/**
 * GPS traces travel as compressed `CKT1` files in the private Storage bucket `traces`
 * (`<uid>/<session>.ckt`), then `attach_trace` links them to the session (DATA_MODEL §3.2, §4).
 *
 * The binary format lives in `@chrono/trace-format` (package of the `api` agent). The engine only
 * knows this small interface, so tests use a fake codec and the app wires the real one with
 * `setTraceCodec(createCkt1Codec(traceFormat))` once the package is linked into the workspace.
 * While no codec is registered, traces simply stay queued (nothing is lost, nothing is sent).
 */
import type { GpsFix, ImuSample } from '@chrono/timing-core';

export interface TraceData {
  fixes: GpsFix[];
  imu: ImuSample[];
}

export interface TraceCodec {
  /** `bytes` is the complete file as stored (CKT1 + gzip); `sha256` is its hex digest. */
  encode(trace: TraceData): Promise<{ bytes: Uint8Array; sha256: string }>;
  decode(bytes: Uint8Array): Promise<TraceData>;
  sha256(bytes: Uint8Array): Promise<string>;
}

/** The three functions of `@chrono/trace-format` the app needs. */
export interface TraceFormatModule {
  encodeTraceFile(trace: TraceData): Promise<Uint8Array>;
  decodeTraceFile(file: Uint8Array): Promise<TraceData>;
  sha256Hex(bytes: Uint8Array): Promise<string>;
}

export function createCkt1Codec(tf: TraceFormatModule): TraceCodec {
  return {
    async encode(trace) {
      const bytes = await tf.encodeTraceFile(trace);
      return { bytes, sha256: await tf.sha256Hex(bytes) };
    },
    decode: (bytes) => tf.decodeTraceFile(bytes),
    sha256: (bytes) => tf.sha256Hex(bytes),
  };
}

let current: TraceCodec | null = null;
export const getTraceCodec = (): TraceCodec | null => current;
export function setTraceCodec(c: TraceCodec | null): void {
  current = c;
}
