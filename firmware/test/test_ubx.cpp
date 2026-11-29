// Tests PC (sans carte) de ubx.h et kbproto.h.
// Compilation : firmware/test/run.sh  (g++ -std=c++17 -Wall -Wextra -Werror)
// Les vecteurs hexadécimaux sont les mêmes que packages/kartbox-protocol/src/vectors.ts.
#include <cstdio>
#include <cstring>
#include <string>

#include "../KartBox_XIAO/ubx.h"
#include "../KartBox_XIAO/kbproto.h"

static int failures = 0;
static int checks = 0;

#define CHECK(cond)                                                    \
  do {                                                                 \
    checks++;                                                          \
    if (!(cond)) {                                                     \
      failures++;                                                      \
      std::printf("ÉCHEC %s:%d : %s\n", __FILE__, __LINE__, #cond);   \
    }                                                                  \
  } while (0)

static std::string hex(const uint8_t* b, size_t n) {
  static const char* d = "0123456789abcdef";
  std::string s;
  for (size_t i = 0; i < n; i++) { s += d[b[i] >> 4]; s += d[b[i] & 15]; }
  return s;
}

static size_t unhex(const char* h, uint8_t* out) {
  size_t n = std::strlen(h) / 2;
  for (size_t i = 0; i < n; i++) {
    unsigned v = 0;
    if (std::sscanf(h + 2 * i, "%2x", &v) != 1) v = 0;
    out[i] = (uint8_t)v;
  }
  return n;
}

// ---- vecteurs partagés avec le TypeScript ----
struct Vec { ubx::PVT pvt; uint8_t seq; const char* hex; };

static const Vec VECTORS[] = {
  // nominal 3D fix, Paris
  {{345600000u, 488566123, 23522219, 12345, 27012345, 850u, 3, 1, 17}, 42,
   "007099146bed1e1dabeb6601d20484690811132a"},
  // lat/lon négatives, vitesse et précision plafonnées, cap 359,99°, fin de semaine, seq 255
  {{604799960u, -346037232, -583815591, 700000, 35999999, 40000u, 2, 0, 31}, 255,
   "d8830c2410e45feb59ae33ddffff9f8cff1f02ff"},
  // pas de fix, vitesse et cap négatifs
  {{0u, 0, 0, -5, -9000000, 0u, 0, 0, 0}, 0, "0000000000000000000000000000786900000000"},
};

static const char* NAV_PVT_FRAME =
    "b56201075c0000709914ea070b18000000371e000000c7cfffff0301ea11abeb66016bed1e1d834c0100c49b0000"
    "52030000b004000020d1ffff881300009cffffff39300000f92c9c01fa000000084c010078000000000000000000"
    "0000000000005abb";

static void testPackBle() {
  for (const Vec& v : VECTORS) {
    uint8_t o[20];
    ubx::packBle(v.pvt, v.seq, o);
    CHECK(hex(o, 20) == v.hex);
    if (hex(o, 20) != v.hex) std::printf("  attendu %s\n  obtenu  %s\n", v.hex, hex(o, 20).c_str());
  }
}

static void testParserNavPvt() {
  uint8_t fr[128];
  size_t n = unhex(NAV_PVT_FRAME, fr);
  CHECK(n == 100);

  ubx::Parser p;
  ubx::PVT out = {};
  int decoded = 0;
  // bruit avant la trame (dont un faux en-tête) puis la trame, deux fois
  const uint8_t noise[] = {0x00, 0xB5, 0x00, 0x24, 0x47, 0xB5, 0xB5};
  for (uint8_t c : noise) decoded += p.feed(c, out);
  for (int rep = 0; rep < 2; rep++)
    for (size_t i = 0; i < n; i++) decoded += p.feed(fr[i], out);
  CHECK(decoded == 2);
  CHECK(p.badChecksum == 0);
  CHECK(out.iTOW == 345600000u);
  CHECK(out.lat == 488566123);
  CHECK(out.lon == 23522219);
  CHECK(out.gSpeed == 12345);
  CHECK(out.headMot == 27012345);
  CHECK(out.hAcc == 850u);
  CHECK(out.fixType == 3);
  CHECK((out.flags & 1) == 1);
  CHECK(out.numSV == 17);

  // la trame décodée produit le vecteur 0
  uint8_t o[20];
  ubx::packBle(out, 42, o);
  CHECK(hex(o, 20) == VECTORS[0].hex);

  // somme de contrôle corrompue : rejetée et comptée
  fr[50] ^= 0xFF;
  int bad = 0;
  for (size_t i = 0; i < n; i++) bad += p.feed(fr[i], out);
  CHECK(bad == 0);
  CHECK(p.badChecksum == 1);
}

static void testAckAndValset() {
  // UBX-ACK-ACK pour CFG-VALSET
  uint8_t payload[2] = {0x06, 0x8A};
  uint8_t f[16];
  size_t n = ubx::frame(0x05, 0x01, payload, 2, f);
  CHECK(n == 10);
  ubx::Parser p;
  ubx::PVT dummy;
  for (size_t i = 0; i < n; i++) p.feed(f[i], dummy);
  CHECK(p.ack == 1 && p.ackCls == 0x06 && p.ackId == 0x8A);

  // CFG-VALSET 25 Hz : clé U2 -> 2 octets de valeur
  ubx::KV kv[] = {{ubx::key::RATE_MEAS, 40}};
  uint8_t v[32];
  size_t len = ubx::valset(kv, 1, v);
  CHECK(len == 8 + 4 + 4 + 2);
  CHECK(hex(v, len) == "b562068a0a0000010000010021302800" + hex(v + 16, 2));
  uint8_t a, b;
  ubx::checksum(v + 2, len - 4, a, b);
  CHECK(v[len - 2] == a && v[len - 1] == b);
  CHECK(ubx::keySize(ubx::key::UART1_BAUDRATE) == 4);
  CHECK(ubx::keySize(ubx::key::SIGNAL_GPS_ENA) == 1);
}

static void testKbFrames() {
  uint8_t st[kb::STATUS_LEN];
  kb::packStatus(87, true, 4218, st);
  CHECK(hex(st, 4) == "57017a10");
  kb::packStatus(140, false, 3650, st);
  CHECK(st[0] == 100);

  kb::Info i = {1, 0, 0, 1, kb::FEAT_IMU | kb::FEAT_DFU, 25, 15, true};
  uint8_t info[kb::INFO_LEN];
  kb::packInfo(i, info);
  CHECK(hex(info, 10) == "010100000103190f0100");  // même exemple que codec.test.ts

  // IMU : 4 échantillons à -1 G / +1 G / +1,04 G et 46 / -1 / 100 °/s
  kb::ImuAccu acc;
  uint8_t im[kb::IMU_LEN];
  CHECK(!kb::packImu(1, acc, 1.0f, 100.0f, im));  // vide : rien
  for (int k = 0; k < 4; k++) {
    const int16_t a[3] = {-1000, 1000, 1040};  // 1 mG/LSB pour le test
    const int16_t g[3] = {460, -10, 1000};     // 100 mdps/LSB = 0,1 °/s
    acc.add(a, g);
  }
  CHECK(kb::packImu(345600000u, acc, 1.0f, 100.0f, im));
  CHECK(hex(im, 16) == "0070991418fce8031004cc01f6ffe803");  // même vecteur que codec.test.ts
  acc.clear();
  CHECK(acc.n == 0);
  CHECK(kb::sat16(1e9f) == 32767 && kb::sat16(-1e9f) == -32768 && kb::sat16(-1.5f) == -2);
}

static void testCommands() {
  kb::Cmd c;
  const uint8_t v0[] = {0x19, 0x0F};
  CHECK(kb::parseCommand(v0, 2, c) && c.type == kb::CMD_SET_RATE && c.hz == 25 && c.mask == 15);
  const uint8_t v0bad[] = {0x00, 0x0F};
  CHECK(!kb::parseCommand(v0bad, 2, c));
  const uint8_t v1rate[] = {0xA1, 0x0A, 0x03};
  CHECK(kb::parseCommand(v1rate, 3, c) && c.type == kb::CMD_SET_RATE && c.hz == 10 && c.mask == 3);
  CHECK(!kb::parseCommand(v1rate, 2, c));
  const uint8_t imuOn[] = {0xA2, 0x01, 0x00};
  CHECK(kb::parseCommand(imuOn, 3, c) && c.type == kb::CMD_IMU && c.enable);
  const uint8_t imuOff[] = {0xA2, 0x00, 0x00};
  CHECK(kb::parseCommand(imuOff, 3, c) && c.type == kb::CMD_IMU && !c.enable);
  const uint8_t dfu[] = {0xA3, 0x44, 0x46};
  CHECK(kb::parseCommand(dfu, 3, c) && c.type == kb::CMD_ENTER_DFU);
  const uint8_t dfuBad[] = {0xA3, 0x44, 0x00};
  CHECK(!kb::parseCommand(dfuBad, 3, c));
  const uint8_t rst[] = {0xA4, 0x52, 0x53};
  CHECK(kb::parseCommand(rst, 3, c) && c.type == kb::CMD_FACTORY_RESET);
  const uint8_t unknown[] = {0xAF, 0x00, 0x00};
  CHECK(!kb::parseCommand(unknown, 3, c));
  CHECK(!kb::parseCommand(v0, 1, c));
}

int main() {
  testPackBle();
  testParserNavPvt();
  testAckAndValset();
  testKbFrames();
  testCommands();
  std::printf("%d vérifications, %d échec(s)\n", checks, failures);
  return failures ? 1 : 0;
}
