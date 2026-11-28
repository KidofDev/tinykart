// ubx.h — protocole u-blox UBX minimal pour KartBox (sans dépendance Arduino, testable sur PC)
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>

namespace ubx {

// ---- Clés de configuration u-blox M10 (UBX-CFG-VALSET) ----
namespace key {
  const uint32_t RATE_MEAS          = 0x30210001; // U2 : période de mesure en ms (100 = 10 Hz, 40 = 25 Hz)
  const uint32_t RATE_NAV           = 0x30210002; // U2 : 1 solution par mesure
  const uint32_t NAVSPG_DYNMODEL    = 0x20110021; // E1 : 4 = automotive
  const uint32_t UART1_BAUDRATE     = 0x40520001; // U4
  const uint32_t UART1INPROT_UBX    = 0x10730001; // L
  const uint32_t UART1OUTPROT_UBX   = 0x10740001; // L
  const uint32_t UART1OUTPROT_NMEA  = 0x10740002; // L
  const uint32_t MSGOUT_NAV_PVT_UART1 = 0x20910007; // U1 : NAV-PVT à chaque solution
  const uint32_t SIGNAL_GPS_ENA     = 0x1031001f; // L
  const uint32_t SIGNAL_SBAS_ENA    = 0x10310020; // L
  const uint32_t SIGNAL_GAL_ENA     = 0x10310021; // L
  const uint32_t SIGNAL_BDS_ENA     = 0x10310022; // L
  const uint32_t SIGNAL_QZSS_ENA    = 0x10310024; // L
  const uint32_t SIGNAL_GLO_ENA     = 0x10310025; // L
}

// Masque des constellations (octet envoyé par l'appli)
enum : uint8_t { GNSS_GPS = 1, GNSS_GAL = 2, GNSS_BDS = 4, GNSS_GLO = 8 };

inline void put16(uint8_t* o, size_t i, uint16_t v) { o[i] = v & 0xFF; o[i + 1] = v >> 8; }
inline void put32(uint8_t* o, size_t i, uint32_t v) { for (int j = 0; j < 4; j++) o[i + j] = (v >> (8 * j)) & 0xFF; }
inline uint16_t get16(const uint8_t* b, size_t i) { return (uint16_t)(b[i] | (b[i + 1] << 8)); }
inline uint32_t get32(const uint8_t* b, size_t i) { return (uint32_t)b[i] | ((uint32_t)b[i + 1] << 8) | ((uint32_t)b[i + 2] << 16) | ((uint32_t)b[i + 3] << 24); }

// Somme de contrôle Fletcher-8 sur classe, id, longueur et charge utile
inline void checksum(const uint8_t* d, size_t n, uint8_t& a, uint8_t& b) {
  a = 0; b = 0;
  for (size_t i = 0; i < n; i++) { a += d[i]; b += a; }
}

// Construit une trame UBX complète dans out (taille >= len + 8). Retourne sa longueur.
inline size_t frame(uint8_t cls, uint8_t id, const uint8_t* payload, uint16_t len, uint8_t* out) {
  out[0] = 0xB5; out[1] = 0x62; out[2] = cls; out[3] = id;
  out[4] = len & 0xFF; out[5] = len >> 8;
  if (len) memcpy(out + 6, payload, len);
  uint8_t a, b; checksum(out + 2, 4 + (size_t)len, a, b);
  out[6 + len] = a; out[7 + len] = b;
  return 8 + (size_t)len;
}

// Taille de la valeur (octets) déduite des bits 28..30 de la clé
inline uint8_t keySize(uint32_t k) {
  switch ((k >> 28) & 7) { case 1: case 2: return 1; case 3: return 2; case 4: return 4; case 5: return 8; default: return 0; }
}

struct KV { uint32_t key; uint32_t val; };

// UBX-CFG-VALSET (0x06 0x8A) appliqué en RAM. n <= 32. out doit faire >= 4 + n*12 + 8 octets.
inline size_t valset(const KV* kv, size_t n, uint8_t* out) {
  uint8_t p[4 + 32 * 12]; size_t len = 0;
  if (n > 32) n = 32;
  p[len++] = 0x00;  // version
  p[len++] = 0x01;  // couche : RAM
  p[len++] = 0x00; p[len++] = 0x00;
  for (size_t i = 0; i < n; i++) {
    put32(p, len, kv[i].key); len += 4;
    uint8_t s = keySize(kv[i].key);
    for (uint8_t j = 0; j < s; j++) p[len++] = j < 4 ? (kv[i].val >> (8 * j)) & 0xFF : 0;
  }
  return frame(0x06, 0x8A, p, (uint16_t)len, out);
}

// Données utiles de UBX-NAV-PVT (0x01 0x07)
struct PVT {
  uint32_t iTOW;     // ms, heure GPS de la semaine (horodatage de la position)
  int32_t  lat, lon; // 1e-7 degré
  int32_t  gSpeed;   // mm/s
  int32_t  headMot;  // 1e-5 degré
  uint32_t hAcc;     // mm
  uint8_t  fixType;  // 0 aucun, 2 = 2D, 3 = 3D
  uint8_t  flags;    // bit0 = gnssFixOK
  uint8_t  numSV;    // satellites utilisés
};

inline void decodePVT(const uint8_t* b, PVT& o) {
  o.iTOW = get32(b, 0);
  o.fixType = b[20]; o.flags = b[21]; o.numSV = b[23];
  o.lon = (int32_t)get32(b, 24); o.lat = (int32_t)get32(b, 28);
  o.hAcc = get32(b, 40);
  o.gSpeed = (int32_t)get32(b, 60); o.headMot = (int32_t)get32(b, 64);
}

// Analyseur octet par octet. feed() renvoie true quand un NAV-PVT valide vient d'être décodé.
class Parser {
 public:
  // Dernier ACK reçu : classe/id du message acquitté, ack = 1 (ACK) ou 0 (NAK)
  uint8_t ackCls = 0, ackId = 0, ack = 0xFF;
  uint32_t badChecksum = 0;
  // Réponse UBX-MON-VER (version du GPS) : permet de vérifier qu'une puce u-blox est authentique
  bool hasMonVer = false;
  uint16_t monVerLen = 0;
  uint8_t monVer[256];

  bool feed(uint8_t c, PVT& out) {
    switch (st) {
      case 0: if (c == 0xB5) st = 1; return false;
      case 1: st = (c == 0x62) ? 2 : (c == 0xB5 ? 1 : 0); return false;
      case 2: cls = c; ca = c; cb = ca; st = 3; return false;
      case 3: id = c; add(c); st = 4; return false;
      case 4: plen = c; add(c); st = 5; return false;
      case 5:
        plen |= (uint16_t)c << 8; add(c); idx = 0;
        if (plen > sizeof(buf)) { st = 0; return false; }  // message trop long : ignoré
        st = plen ? 6 : 7; return false;
      case 6: buf[idx++] = c; add(c); if (idx >= plen) st = 7; return false;
      case 7: if (c == ca) st = 8; else { badChecksum++; st = 0; } return false;
      case 8:
        st = 0;
        if (c != cb) { badChecksum++; return false; }
        if (cls == 0x05 && plen == 2) { ackCls = buf[0]; ackId = buf[1]; ack = id; return false; }
        if (cls == 0x01 && id == 0x07 && plen == 92) { decodePVT(buf, out); return true; }
        if (cls == 0x0A && id == 0x04 && plen >= 40) { memcpy(monVer, buf, plen); monVerLen = plen; hasMonVer = true; }
        return false;
    }
    st = 0; return false;
  }

 private:
  uint8_t st = 0, cls = 0, id = 0, ca = 0, cb = 0;
  uint16_t plen = 0, idx = 0;
  uint8_t buf[256];
  void add(uint8_t c) { ca += c; cb += ca; }
};

// Paquet Bluetooth de 20 octets (tient dans un MTU BLE par défaut)
//  0 u32 iTOW ms | 4 i32 lat 1e-7 | 8 i32 lon 1e-7 | 12 u16 vitesse cm/s | 14 u16 cap 0,01°
// 16 u8 précision dm | 17 u8 satellites | 18 u8 fixType (bits 0-3) + gnssFixOK (bit 4) | 19 u8 compteur
inline void packBle(const PVT& p, uint8_t seq, uint8_t* o) {
  put32(o, 0, p.iTOW);
  put32(o, 4, (uint32_t)p.lat);
  put32(o, 8, (uint32_t)p.lon);
  int32_t sp = p.gSpeed < 0 ? 0 : p.gSpeed / 10; if (sp > 65535) sp = 65535;
  put16(o, 12, (uint16_t)sp);
  int32_t h = (p.headMot / 1000) % 36000; if (h < 0) h += 36000;
  put16(o, 14, (uint16_t)h);
  uint32_t acc = p.hAcc / 100; if (acc > 255) acc = 255;
  o[16] = (uint8_t)acc;
  o[17] = p.numSV;
  o[18] = (p.fixType & 0x0F) | ((p.flags & 1) << 4);
  o[19] = seq;
}

}  // namespace ubx
