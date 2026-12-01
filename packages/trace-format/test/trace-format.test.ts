import {
  decodeTrace,
  decodeTraceFile,
  encodeTrace,
  encodeTraceFile,
  gunzipBytes,
  gzipBytes,
  sha256Hex,
  TraceFormatError,
  type Trace,
  type TraceFix,
} from '../src';

function synthetic(n: number, withImu = false): Trace {
  const fixes: TraceFix[] = [];
  for (let i = 0; i < n; i++) {
    fixes.push({
      t: 1_234_567.8 + i * 40,
      lat: 48.8566123 + Math.sin(i / 50) * 0.001,
      lon: 2.3522456 + Math.cos(i / 50) * 0.001,
      speed: 12.34 + (i % 7) * 0.5,
      heading: (i * 3.37) % 360,
      hAcc: 0.8 + (i % 3) * 0.1,
      alt: 35.2 + (i % 5) * 0.1,
      sats: 18 + (i % 4),
      fixType: 3,
      source: 'kartbox',
    });
  }
  const imu = withImu
    ? Array.from({ length: n }, (_, i) => ({
        t: 1_234_567.8 + i * 40,
        ax: Math.sin(i / 9) * 1.2,
        ay: Math.cos(i / 9) * 0.8,
        az: 1 + (i % 4) * 0.001,
        gx: (i % 11) * 0.7,
        gy: -(i % 5) * 1.3,
        gz: 5.5,
      }))
    : [];
  return { fixes, imu };
}

describe('CKT1 round trip', () => {
  it('conserve les valeurs aux précisions annoncées', () => {
    const trace = synthetic(500, true);
    const back = decodeTrace(encodeTrace(trace));
    expect(back.fixes).toHaveLength(500);
    expect(back.imu).toHaveLength(500);
    trace.fixes.forEach((f, i) => {
      const g = back.fixes[i] as TraceFix;
      expect(Math.abs(g.t - f.t)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(g.lat - f.lat)).toBeLessThanOrEqual(5e-8);
      expect(Math.abs(g.lon - f.lon)).toBeLessThanOrEqual(5e-8);
      expect(Math.abs((g.speed as number) - (f.speed as number))).toBeLessThanOrEqual(0.005);
      expect(Math.abs((g.heading as number) - (f.heading as number))).toBeLessThanOrEqual(0.005);
      expect(Math.abs((g.hAcc as number) - (f.hAcc as number))).toBeLessThanOrEqual(0.05);
      expect(Math.abs((g.alt as number) - (f.alt as number))).toBeLessThanOrEqual(0.05);
      expect(g.sats).toBe(f.sats);
      expect(g.fixType).toBe(f.fixType);
      expect(g.source).toBe('kartbox');
    });
    trace.imu.forEach((s, i) => {
      const g = back.imu[i];
      expect(Math.abs((g?.ax as number) - s.ax)).toBeLessThanOrEqual(0.0005);
      expect(Math.abs((g?.gx as number) - (s.gx as number))).toBeLessThanOrEqual(0.05);
      expect(g?.gz).toBeCloseTo(5.5, 1);
    });
  });

  it('est stable : ré-encoder le décodé redonne les mêmes octets', () => {
    const once = encodeTrace(synthetic(200, true));
    const twice = encodeTrace(decodeTrace(once));
    expect(Buffer.from(twice).equals(Buffer.from(once))).toBe(true);
  });

  it('gère les null, les trois sources et l absence d altitude', () => {
    const trace: Trace = {
      fixes: [
        { t: 0, lat: 0, lon: 0, speed: null, heading: null, hAcc: null, source: 'phone' },
        { t: 1000, lat: -33.5, lon: -70.25, speed: 0, heading: 0, hAcc: 0, source: 'replay' },
        { t: 2000, lat: 90, lon: -180, speed: 55, heading: 359.99, hAcc: 12, source: 'kartbox' },
      ],
      imu: [{ t: 5, ax: 0, ay: 0, az: -1 }],
    };
    const raw = encodeTrace(trace);
    expect(raw[5]).toBe(1); // drapeau IMU seul, pas d'altitude
    const back = decodeTrace(raw);
    expect(back.fixes[0]).toMatchObject({
      speed: null,
      heading: null,
      hAcc: null,
      source: 'phone',
    });
    expect(back.fixes[0]?.alt).toBeUndefined();
    expect(back.fixes[1]).toMatchObject({ speed: 0, heading: 0, hAcc: 0, source: 'replay' });
    expect(back.fixes[2]).toMatchObject({ lat: 90, lon: -180, source: 'kartbox' });
    expect(back.imu[0]).toEqual({ t: 5, ax: 0, ay: 0, az: -1 });
  });

  it('accepte une trace vide', () => {
    const raw = encodeTrace({ fixes: [], imu: [] });
    expect(raw).toHaveLength(16);
    expect(decodeTrace(raw)).toEqual({ fixes: [], imu: [] });
  });

  it('écrit des entiers au-delà de 32 bits sans troncature', () => {
    const t = 3_000_000_000 / 10; // 3e9 dixièmes de ms
    const back = decodeTrace(encodeTrace({ fixes: [{ ...synthetic(1).fixes[0]!, t }], imu: [] }));
    expect(back.fixes[0]?.t).toBe(t);
  });

  it('source inconnue ⇒ codée comme kartbox (0)', () => {
    const fix = { ...synthetic(1).fixes[0]!, source: 'x' as never };
    expect(decodeTrace(encodeTrace({ fixes: [fix], imu: [] })).fixes[0]?.source).toBe('kartbox');
  });
});

describe('vecteur fixe', () => {
  it('produit exactement ces octets (le format ne doit pas dériver)', () => {
    const raw = encodeTrace({
      fixes: [
        {
          t: 100,
          lat: 48.5,
          lon: 2.25,
          speed: 10,
          heading: 90,
          hAcc: 1,
          sats: 12,
          fixType: 3,
          source: 'kartbox',
        },
        {
          t: 140,
          lat: 48.5000001,
          lon: 2.2499998,
          speed: 10.5,
          heading: 91,
          hAcc: 1,
          sats: 12,
          fixType: 3,
          source: 'kartbox',
        },
      ],
      imu: [],
    });
    expect(Buffer.from(raw).toString('hex')).toBe(
      '434b5431' + // magic CKT1
        '01' + // version
        '00' + // drapeaux : ni IMU ni altitude
        '0000' + // réservé
        '02000000' + // 2 points
        '00000000' + // 0 échantillon IMU
        'd00fa006' + // t : 1000 puis +400 (0,1 ms)
        '808dc4ce03' + // lat : 485000000, delta puis +1 (zigzag)
        '02c0caba15' + // lon, puis speed, heading, hAcc, sats, fixType, source
        '03d20f64d28c01c80116001a0008000000',
    );
  });
});

describe('entrées invalides', () => {
  const good = encodeTrace(synthetic(10, true));

  it('refuse un en-tête trop court, un mauvais magic ou une version inconnue', () => {
    expect(() => decodeTrace(new Uint8Array(4))).toThrow(TraceFormatError);
    const bad = good.slice();
    bad[0] = 0;
    expect(() => decodeTrace(bad)).toThrow('bad magic');
    const ver = good.slice();
    ver[4] = 9;
    expect(() => decodeTrace(ver)).toThrow('unsupported version 9');
  });

  it('refuse les comptes énormes ou supérieurs aux données', () => {
    const huge = good.slice();
    huge.set([0xff, 0xff, 0xff, 0xff], 8);
    expect(() => decodeTrace(huge)).toThrow('too many points');
    const lying = good.slice();
    lying.set([0xff, 0xff, 0x0f, 0x00], 8);
    expect(() => decodeTrace(lying)).toThrow('count exceeds data');
  });

  it('refuse les données tronquées ou suivies d octets en trop', () => {
    expect(() => decodeTrace(good.slice(0, good.length - 3))).toThrow(TraceFormatError);
    const longer = new Uint8Array(good.length + 1);
    longer.set(good);
    expect(() => decodeTrace(longer)).toThrow('trailing bytes');
  });

  it('refuse un varint de plus de 9 octets et une source hors table', () => {
    const w = good.slice(0, 16 + 9 * 10); // en-tête + octets quelconques
    const header = Uint8Array.from([...w.slice(0, 8), 1, 0, 0, 0, 0, 0, 0, 0]);
    const body = new Uint8Array(20).fill(0x80);
    const bytes = new Uint8Array(header.length + body.length);
    bytes.set(header);
    bytes.set(body, header.length);
    expect(() => decodeTrace(bytes)).toThrow('varint too long');

    const one = encodeTrace(synthetic(1)).slice();
    one[one.length - 1] = 6; // zigzag(3) = source 3 : inconnue
    expect(() => decodeTrace(one)).toThrow('bad source');
  });

  it('refuse les valeurs non finies et les traces démesurées à l encodage', () => {
    const f = synthetic(1).fixes[0]!;
    expect(() => encodeTrace({ fixes: [{ ...f, lat: NaN }], imu: [] })).toThrow(
      'lat is not finite',
    );
    expect(() => encodeTrace({ fixes: [], imu: [{ t: 0, ax: Infinity, ay: 0, az: 0 }] })).toThrow(
      'imu.ax is not finite',
    );
    expect(() => encodeTrace({ fixes: new Array(5_000_001) as TraceFix[], imu: [] })).toThrow(
      'too many points',
    );
  });
});

describe('gzip et SHA-256', () => {
  it('fichier .ckt : aller-retour et gain de taille', async () => {
    const trace = synthetic(5000);
    const file = await encodeTraceFile(trace);
    expect(file[0]).toBe(0x1f);
    expect(file[1]).toBe(0x8b);
    expect(file.length / 5000).toBeLessThan(12);
    const back = await decodeTraceFile(file);
    expect(back.fixes).toHaveLength(5000);
  });

  it('gzip/gunzip octet pour octet ; entrée non gzip refusée', async () => {
    const data = Uint8Array.from({ length: 3000 }, (_, i) => i % 13);
    expect(Buffer.from(await gunzipBytes(await gzipBytes(data))).equals(Buffer.from(data))).toBe(
      true,
    );
    await expect(decodeTraceFile(Uint8Array.from([1, 2, 3, 4]))).rejects.toThrow('not gzip');
  });

  it('SHA-256 : vecteur connu', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
