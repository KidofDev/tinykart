// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/trace-format/src — ne pas modifier.
/**
 * CKT1 — format binaire de trace GPS/IMU (docs/backend/ARCHITECTURE.md §7.2).
 *
 * Fichier unique, sans dépendance, sans import : il tourne tel quel dans l'app (Hermes),
 * Node (jest) et Deno (Edge Functions). Les types sont structurellement identiques à
 * `GpsFix` / `ImuSample` de `@chrono/timing-core`.
 *
 * Disposition : en-tête de 16 octets, puis une colonne par champ ; chaque colonne est une
 * suite de varints zigzag de **deltas** (la première valeur est un delta depuis 0). `null`
 * s'écrit 0 et les valeurs présentes sont décalées de +1. Le tout est ensuite gzippé
 * (`gzipBytes`) ; `encodeTrace`/`decodeTrace` travaillent sur le binaire non compressé.
 */

export type TraceSource = 'kartbox' | 'phone' | 'replay';

export interface TraceFix {
  t: number;
  lat: number;
  lon: number;
  speed: number | null;
  heading: number | null;
  hAcc: number | null;
  alt?: number | null;
  sats?: number | null;
  fixType?: number | null;
  source: TraceSource;
}

export interface TraceImu {
  t: number;
  ax: number;
  ay: number;
  az: number;
  gx?: number;
  gy?: number;
  gz?: number;
}

export interface Trace {
  fixes: TraceFix[];
  imu: TraceImu[];
}

export const MAGIC = 'CKT1';
export const VERSION = 1;
export const HEADER_BYTES = 16;
/** Garde-fou de décodage : une trace de 5 Mo gzippée ne dépasse jamais ce nombre de points. */
export const MAX_POINTS = 5_000_000;

const FLAG_IMU = 1;
const FLAG_ALT = 2;
const SOURCES: TraceSource[] = ['kartbox', 'phone', 'replay'];
/** Colonnes minimales par point (chacune ≥ 1 octet) : sert à refuser un en-tête mensonger. */
const FIX_COLUMNS_MIN = 9;
const IMU_COLUMNS = 7;

export class TraceFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TraceFormatError';
  }
}

// ---------------------------------------------------------------- varint zigzag

/** Entiers sûrs (|n| < 2^53) : pas d'opérateurs bit à bit, donc pas de troncature à 32 bits. */
class Writer {
  private buf = new Uint8Array(1024);
  length = 0;

  private ensure(extra: number): void {
    if (this.length + extra <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.length + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }

  byte(b: number): void {
    this.ensure(1);
    this.buf[this.length++] = b;
  }

  u32(n: number): void {
    this.ensure(4);
    for (let i = 0; i < 4; i++) this.buf[this.length++] = Math.floor(n / 2 ** (8 * i)) % 256;
  }

  signed(n: number): void {
    let z = n >= 0 ? n * 2 : -n * 2 - 1;
    this.ensure(9);
    while (z >= 128) {
      this.buf[this.length++] = (z % 128) + 128;
      z = Math.floor(z / 128);
    }
    this.buf[this.length++] = z;
  }

  bytes(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

class Reader {
  pos = 0;
  constructor(private readonly buf: Uint8Array) {}

  byte(): number {
    const b = this.buf[this.pos++];
    if (b === undefined) throw new TraceFormatError('truncated');
    return b;
  }

  u32(): number {
    let n = 0;
    for (let i = 0; i < 4; i++) n += this.byte() * 2 ** (8 * i);
    return n;
  }

  signed(): number {
    let z = 0;
    let mul = 1;
    for (let i = 0; i < 9; i++) {
      const b = this.byte();
      z += (b % 128) * mul;
      if (b < 128) return z % 2 === 0 ? z / 2 : -(z + 1) / 2;
      mul *= 128;
    }
    throw new TraceFormatError('varint too long');
  }
}

function writeColumn(w: Writer, values: number[]): void {
  let prev = 0;
  for (const v of values) {
    w.signed(v - prev);
    prev = v;
  }
}

function readColumn(r: Reader, n: number): number[] {
  const out = new Array<number>(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    prev += r.signed();
    out[i] = prev;
  }
  return out;
}

// ---------------------------------------------------------------- quantification

const q = (v: number, scale: number): number => Math.round(v * scale);
const qn = (v: number | null | undefined, scale: number): number =>
  v == null || !Number.isFinite(v) ? 0 : Math.round(v * scale) + 1;
const dn = (v: number, scale: number): number | null => (v === 0 ? null : (v - 1) / scale);

function checkFinite(label: string, v: number): void {
  if (!Number.isFinite(v)) throw new TraceFormatError(`${label} is not finite`);
}

// ---------------------------------------------------------------- codage

/** Binaire CKT1 non compressé. */
export function encodeTrace(trace: Trace): Uint8Array {
  const { fixes, imu } = trace;
  if (fixes.length > MAX_POINTS || imu.length > MAX_POINTS) {
    throw new TraceFormatError('too many points');
  }
  for (const f of fixes) {
    checkFinite('t', f.t);
    checkFinite('lat', f.lat);
    checkFinite('lon', f.lon);
  }
  for (const s of imu) {
    checkFinite('imu.t', s.t);
    checkFinite('imu.ax', s.ax);
    checkFinite('imu.ay', s.ay);
    checkFinite('imu.az', s.az);
  }
  const hasAlt = fixes.some((f) => f.alt != null && Number.isFinite(f.alt));
  const w = new Writer();
  for (let i = 0; i < 4; i++) w.byte(MAGIC.charCodeAt(i));
  w.byte(VERSION);
  w.byte((imu.length > 0 ? FLAG_IMU : 0) | (hasAlt ? FLAG_ALT : 0));
  w.byte(0);
  w.byte(0);
  w.u32(fixes.length);
  w.u32(imu.length);

  writeColumn(
    w,
    fixes.map((f) => q(f.t, 10)),
  );
  writeColumn(
    w,
    fixes.map((f) => q(f.lat, 1e7)),
  );
  writeColumn(
    w,
    fixes.map((f) => q(f.lon, 1e7)),
  );
  writeColumn(
    w,
    fixes.map((f) => qn(f.speed, 100)),
  );
  writeColumn(
    w,
    fixes.map((f) => qn(f.heading, 100)),
  );
  writeColumn(
    w,
    fixes.map((f) => qn(f.hAcc, 10)),
  );
  if (hasAlt)
    writeColumn(
      w,
      fixes.map((f) => qn(f.alt, 10)),
    );
  writeColumn(
    w,
    fixes.map((f) => qn(f.sats, 1)),
  );
  writeColumn(
    w,
    fixes.map((f) => qn(f.fixType, 1)),
  );
  writeColumn(
    w,
    fixes.map((f) => Math.max(0, SOURCES.indexOf(f.source))),
  );

  if (imu.length > 0) {
    writeColumn(
      w,
      imu.map((s) => q(s.t, 10)),
    );
    writeColumn(
      w,
      imu.map((s) => q(s.ax, 1000)),
    );
    writeColumn(
      w,
      imu.map((s) => q(s.ay, 1000)),
    );
    writeColumn(
      w,
      imu.map((s) => q(s.az, 1000)),
    );
    writeColumn(
      w,
      imu.map((s) => qn(s.gx, 10)),
    );
    writeColumn(
      w,
      imu.map((s) => qn(s.gy, 10)),
    );
    writeColumn(
      w,
      imu.map((s) => qn(s.gz, 10)),
    );
  }
  return w.bytes();
}

/** Lit un binaire CKT1 non compressé. Lève `TraceFormatError` si le contenu est invalide. */
export function decodeTrace(bytes: Uint8Array): Trace {
  if (bytes.length < HEADER_BYTES) throw new TraceFormatError('too short');
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) throw new TraceFormatError('bad magic');
  }
  const r = new Reader(bytes);
  r.pos = 4;
  const version = r.byte();
  if (version !== VERSION) throw new TraceFormatError(`unsupported version ${version}`);
  const flags = r.byte();
  r.byte();
  r.byte();
  const nFix = r.u32();
  const nImu = r.u32();
  if (nFix > MAX_POINTS || nImu > MAX_POINTS) throw new TraceFormatError('too many points');
  const hasImu = (flags & FLAG_IMU) !== 0;
  const minBytes = nFix * FIX_COLUMNS_MIN + (hasImu ? nImu * IMU_COLUMNS : 0);
  if (minBytes > bytes.length - HEADER_BYTES) throw new TraceFormatError('count exceeds data');

  const t = readColumn(r, nFix);
  const lat = readColumn(r, nFix);
  const lon = readColumn(r, nFix);
  const speed = readColumn(r, nFix);
  const heading = readColumn(r, nFix);
  const hAcc = readColumn(r, nFix);
  const alt = flags & FLAG_ALT ? readColumn(r, nFix) : null;
  const sats = readColumn(r, nFix);
  const fixType = readColumn(r, nFix);
  const source = readColumn(r, nFix);

  const fixes: TraceFix[] = [];
  for (let i = 0; i < nFix; i++) {
    const src = SOURCES[source[i] as number];
    if (!src) throw new TraceFormatError('bad source');
    const fix: TraceFix = {
      t: (t[i] as number) / 10,
      lat: (lat[i] as number) / 1e7,
      lon: (lon[i] as number) / 1e7,
      speed: dn(speed[i] as number, 100),
      heading: dn(heading[i] as number, 100),
      hAcc: dn(hAcc[i] as number, 10),
      sats: dn(sats[i] as number, 1),
      fixType: dn(fixType[i] as number, 1),
      source: src,
    };
    if (alt) fix.alt = dn(alt[i] as number, 10);
    fixes.push(fix);
  }

  const imu: TraceImu[] = [];
  if (hasImu && nImu > 0) {
    const it = readColumn(r, nImu);
    const ax = readColumn(r, nImu);
    const ay = readColumn(r, nImu);
    const az = readColumn(r, nImu);
    const gx = readColumn(r, nImu);
    const gy = readColumn(r, nImu);
    const gz = readColumn(r, nImu);
    for (let i = 0; i < nImu; i++) {
      const s: TraceImu = {
        t: (it[i] as number) / 10,
        ax: (ax[i] as number) / 1000,
        ay: (ay[i] as number) / 1000,
        az: (az[i] as number) / 1000,
      };
      const x = dn(gx[i] as number, 10);
      const y = dn(gy[i] as number, 10);
      const z = dn(gz[i] as number, 10);
      if (x !== null) s.gx = x;
      if (y !== null) s.gy = y;
      if (z !== null) s.gz = z;
      imu.push(s);
    }
  }
  if (r.pos !== bytes.length) throw new TraceFormatError('trailing bytes');
  return { fixes, imu };
}

// ---------------------------------------------------------------- gzip + SHA-256

async function pump(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

async function through(
  bytes: Uint8Array,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  const done = pump(transform.readable as ReadableStream<Uint8Array>);
  // Les deux promesses doivent être attendues ensemble : si le flux est invalide, la
  // lecture échoue avant la fin de l'écriture.
  const feed = writer.write(bytes as never).then(() => writer.close());
  const [out] = await Promise.all([done, feed]);
  return out;
}

/** gzip (Node ≥ 18, Deno, navigateurs). Dans l'app (Hermes) on passe par fflate à la place. */
export function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  return through(bytes, new CompressionStream('gzip'));
}

export function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  return through(bytes, new DecompressionStream('gzip'));
}

/** Fichier `.ckt` complet : CKT1 gzippé. */
export async function encodeTraceFile(trace: Trace): Promise<Uint8Array> {
  return gzipBytes(encodeTrace(trace));
}

export async function decodeTraceFile(file: Uint8Array): Promise<Trace> {
  let raw: Uint8Array;
  try {
    raw = await gunzipBytes(file);
  } catch {
    throw new TraceFormatError('not gzip');
  }
  return decodeTrace(raw);
}

/** SHA-256 hexadécimal minuscule (même valeur que `sessions.trace_sha256`). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as never);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
