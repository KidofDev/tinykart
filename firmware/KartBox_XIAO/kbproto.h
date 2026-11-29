// kbproto.h — trames Bluetooth KartBox v1 (sans dépendance Arduino, testable sur PC)
//
// Miroir exact de packages/kartbox-protocol (TypeScript). Toute modification ici doit être
// reportée là-bas, avec ses vecteurs de test (firmware/test/test_ubx.cpp).
// Petit-boutiste partout. La trame position (0002) est dans ubx.h::packBle (v0 = v1).
#pragma once
#include <stdint.h>
#include <stddef.h>
#include "ubx.h"

namespace kb {

const uint8_t PROTOCOL_VERSION = 1;

// Tailles des trames
const size_t STATUS_LEN = 4;   // 0004
const size_t INFO_LEN = 10;    // 0005
const size_t IMU_LEN = 16;     // 0006
const size_t CMD_MAX_LEN = 20; // 0003

// Bits de « features » (octet 5 de la trame info)
enum : uint8_t { FEAT_IMU = 1, FEAT_DFU = 2, FEAT_LOG = 4 };
// Octet 8 de la trame info : bit0 = flux IMU actif
enum : uint8_t { INFO_FLAG_IMU_ON = 1 };

// Codes des commandes v1 (premier octet >= 0xA0 ; une commande v0 commence par la fréquence 1..25)
enum : uint8_t { OP_SET_RATE = 0xA1, OP_IMU = 0xA2, OP_ENTER_DFU = 0xA3, OP_FACTORY_RESET = 0xA4 };
const uint8_t DFU_MAGIC[2] = {0x44, 0x46};    // "DF"
const uint8_t RESET_MAGIC[2] = {0x52, 0x53};  // "RS"

// ---- 0004 état batterie : [pct, en charge, mV u16] ----
inline void packStatus(uint8_t pct, bool charging, uint16_t mv, uint8_t* o) {
  o[0] = pct > 100 ? 100 : pct;
  o[1] = charging ? 1 : 0;
  ubx::put16(o, 2, mv);
}

// ---- 0005 infos : version protocole, firmware, matériel, capacités, réglages courants ----
struct Info {
  uint8_t fwMajor, fwMinor, fwPatch;
  uint8_t hwRev;
  uint8_t features;  // FEAT_*
  uint8_t rateHz;
  uint8_t gnssMask;
  bool imuOn;
};

inline void packInfo(const Info& i, uint8_t* o) {
  o[0] = PROTOCOL_VERSION;
  o[1] = i.fwMajor; o[2] = i.fwMinor; o[3] = i.fwPatch;
  o[4] = i.hwRev;
  o[5] = i.features;
  o[6] = i.rateHz;
  o[7] = i.gnssMask;
  o[8] = i.imuOn ? INFO_FLAG_IMU_ON : 0;
  o[9] = 0;
}

// ---- 0006 IMU : iTOW u32 · ax ay az i16 (mG) · gx gy gz i16 (0,1 °/s) ----
inline int16_t sat16(float v) {
  if (v != v) return 0;  // NaN
  float r = v < 0 ? v - 0.5f : v + 0.5f;
  if (r > 32767.0f) return 32767;
  if (r < -32768.0f) return -32768;
  return (int16_t)r;
}

// Moyenne de n échantillons bruts (sommes int32) convertie en mG et 0,1 °/s.
//   accMgPerLsb  : sensibilité accéléro (0,488 mG/LSB à ±16 G)
//   gyroMdpsPerLsb : sensibilité gyro (17,5 mdps/LSB à ±500 °/s)
struct ImuAccu {
  int32_t a[3] = {0, 0, 0};
  int32_t g[3] = {0, 0, 0};
  uint16_t n = 0;
  void add(const int16_t acc[3], const int16_t gyr[3]) {
    for (int k = 0; k < 3; k++) { a[k] += acc[k]; g[k] += gyr[k]; }
    n++;
  }
  void clear() { for (int k = 0; k < 3; k++) { a[k] = 0; g[k] = 0; } n = 0; }
};

// Renvoie false (rien écrit) si aucun échantillon n'a été accumulé.
inline bool packImu(uint32_t iTOW, const ImuAccu& s, float accMgPerLsb, float gyroMdpsPerLsb, uint8_t* o) {
  if (s.n == 0) return false;
  ubx::put32(o, 0, iTOW);
  for (int k = 0; k < 3; k++) {
    float mg = (float)s.a[k] * accMgPerLsb / s.n;
    float ddps = (float)s.g[k] * gyroMdpsPerLsb / 100.0f / s.n;  // mdps -> 0,1 °/s
    ubx::put16(o, 4 + 2 * k, (uint16_t)sat16(mg));
    ubx::put16(o, 10 + 2 * k, (uint16_t)sat16(ddps));
  }
  return true;
}

// ---- 0003 commandes ----
enum CmdType : uint8_t { CMD_NONE = 0, CMD_SET_RATE, CMD_IMU, CMD_ENTER_DFU, CMD_FACTORY_RESET };
struct Cmd {
  CmdType type = CMD_NONE;
  uint8_t hz = 0, mask = 0;
  bool enable = false;
};

// v0 : [Hz 1..25, masque] (2 octets) — v1 : [code, arg1, arg2] (>= 3 octets, code >= 0xA0).
// Renvoie false si la commande est invalide (ignorée par le boîtier).
inline bool parseCommand(const uint8_t* d, uint16_t len, Cmd& c) {
  c = Cmd();
  if (len < 2) return false;
  if (d[0] < 0xA0) {
    if (d[0] < 1 || d[0] > 25 || !(d[1] & 0x0F)) return false;
    c.type = CMD_SET_RATE; c.hz = d[0]; c.mask = d[1] & 0x0F;
    return true;
  }
  if (len < 3) return false;
  switch (d[0]) {
    case OP_SET_RATE:
      if (d[1] < 1 || d[1] > 25 || !(d[2] & 0x0F)) return false;
      c.type = CMD_SET_RATE; c.hz = d[1]; c.mask = d[2] & 0x0F;
      return true;
    case OP_IMU:
      c.type = CMD_IMU; c.enable = d[1] != 0;
      return true;
    case OP_ENTER_DFU:
      if (d[1] != DFU_MAGIC[0] || d[2] != DFU_MAGIC[1]) return false;
      c.type = CMD_ENTER_DFU;
      return true;
    case OP_FACTORY_RESET:
      if (d[1] != RESET_MAGIC[0] || d[2] != RESET_MAGIC[1]) return false;
      c.type = CMD_FACTORY_RESET;
      return true;
  }
  return false;
}

}  // namespace kb
