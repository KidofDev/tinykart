// KartBox — version Seeed XIAO nRF52840 Sense + GPS u-blox NEO-M9N (ou M10)
//
// - GPS configuré en UBX, NAV-PVT jusqu'à 25 Hz, envoyé en Bluetooth LE au téléphone
// - Charge de la batterie par l'USB-C de la XIAO (100 mA), niveau et état de charge envoyés à l'appli
// - Réglages (fréquence, constellations) gardés en mémoire flash
//
// Arduino IDE : gestionnaire de cartes -> "Seeed nRF52 Boards" (PAS la version "mbed"),
// carte "Seeed XIAO nRF52840 Sense".

#include <bluefruit.h>
#include <Adafruit_LittleFS.h>
#include <InternalFileSystem.h>
#include "ubx.h"

using namespace Adafruit_LittleFS_Namespace;

// ---------- Broches XIAO nRF52840 (cœur Seeed non-mbed) ----------
// GPS sur Serial1 : D6 = TX de la XIAO -> RX du GPS ; D7 = RX de la XIAO <- TX du GPS
#ifndef PIN_VBAT
#define PIN_VBAT 32            // P0.31 : entrée de mesure de la batterie (diviseur ~1/3 sur la carte)
#endif
#ifndef PIN_VBAT_ENABLE
#define PIN_VBAT_ENABLE 14     // P0.14 : LOW = mesure active. À GARDER À LOW (voir la doc Seeed)
#endif
#define PIN_HICHG 22           // P0.13 : LOW = charge 100 mA (sinon 50 mA)
#define PIN_CHG_STATE 23       // P0.17 : LOW = en charge
#ifndef LED_BLUE
#define LED_BLUE 12
#endif
#define LED_ON LOW             // LED RGB de la XIAO : allumée à l'état bas

#define DEVICE_NAME "KartBox"
#define GPS_BAUD 115200

// Diviseur de tension de la carte : 1 MΩ / 510 kΩ
const float VBAT_RATIO = (1000.0f + 510.0f) / 510.0f;

// UUID 128 bits, octets dans l'ordre inverse (format Bluefruit)
// 8f1e000X-6b5d-4c2e-9a1f-4b6172744278
#define KB_UUID(x) {0x78, 0x42, 0x74, 0x72, 0x61, 0x4b, 0x1f, 0x9a, 0x2e, 0x4c, 0x5d, 0x6b, (x), 0x00, 0x1e, 0x8f}
const uint8_t UUID_SVC[16]    = KB_UUID(0x01);
const uint8_t UUID_DATA[16]   = KB_UUID(0x02);  // notifications : positions (20 octets)
const uint8_t UUID_CMD[16]    = KB_UUID(0x03);  // écriture : [Hz, masque GNSS]
const uint8_t UUID_STATUS[16] = KB_UUID(0x04);  // notifications : [batterie %, en charge, mV (u16)]

BLEService kbService(UUID_SVC);
BLECharacteristic dataChr(UUID_DATA);
BLECharacteristic cmdChr(UUID_CMD);
BLECharacteristic statusChr(UUID_STATUS);
BLEBas blebas;  // service batterie standard (lisible par d'autres applis)

ubx::Parser parser;
volatile bool cfgPending = false;
volatile uint8_t wantRate = 25, wantMask = 15;
uint8_t curRate = 25, curMask = 15;  // NEO-M9N : 25 Hz avec GPS + Galileo + BeiDou + GLONASS

uint8_t seq = 0;
uint32_t fixCount = 0, lastReport = 0, lastFixMs = 0, lastBatt = 0;
ubx::PVT lastPvt = {};
uint8_t battPct = 0, battCharging = 0;
uint16_t battMv = 0;

void led(bool on) { digitalWrite(LED_BLUE, on ? LED_ON : !LED_ON); }

// ---------- Réglages en flash ----------
const char* CFG_FILE = "/kartbox.cfg";
void loadSettings() {
  File f(InternalFS);
  if (f.open(CFG_FILE, FILE_O_READ)) {
    uint8_t b[2];
    if (f.read(b, 2) == 2 && b[0] >= 1 && b[0] <= 25 && (b[1] & 0x0F)) { curRate = b[0]; curMask = b[1]; }
    f.close();
  }
}
void saveSettings() {
  InternalFS.remove(CFG_FILE);
  File f(InternalFS);
  if (f.open(CFG_FILE, FILE_O_WRITE)) { uint8_t b[2] = {curRate, curMask}; f.write(b, 2); f.close(); }
}

// ---------- GPS ----------
void sendFrame(const uint8_t* f, size_t n) { Serial1.write(f, n); Serial1.flush(); }

int waitAck(uint32_t timeoutMs) {
  parser.ack = 0xFF;
  ubx::PVT dummy;
  uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    while (Serial1.available()) {
      parser.feed((uint8_t)Serial1.read(), dummy);
      if (parser.ack != 0xFF && parser.ackCls == 0x06 && parser.ackId == 0x8A) return parser.ack;
    }
    delay(2);
  }
  return -1;
}

int valset(const ubx::KV* kv, size_t n) {
  uint8_t f[4 + 32 * 12 + 8];
  size_t len = ubx::valset(kv, n, f);
  sendFrame(f, len);
  return waitAck(600);
}

void forceBaud() {
  const uint32_t bauds[] = {9600, 38400, 57600, 115200, 230400, 460800};
  ubx::KV kv[] = {{ubx::key::UART1_BAUDRATE, GPS_BAUD}};
  uint8_t f[32];
  size_t len = ubx::valset(kv, 1, f);
  for (uint32_t b : bauds) {
    Serial1.end();
    Serial1.begin(b);
    delay(60);
    sendFrame(f, len);
    delay(60);
  }
  Serial1.end();
  Serial1.begin(GPS_BAUD);
  delay(100);
  while (Serial1.available()) Serial1.read();
}

bool configureGps(uint8_t rateHz, uint8_t mask) {
  if (rateHz < 1) rateHz = 1;
  if (rateHz > 25) rateHz = 25;
  if (!(mask & 0x0F)) mask = ubx::GNSS_GPS;

  ubx::KV base[] = {
    {ubx::key::UART1INPROT_UBX, 1},
    {ubx::key::UART1OUTPROT_UBX, 1},
    {ubx::key::UART1OUTPROT_NMEA, 0},
    {ubx::key::MSGOUT_NAV_PVT_UART1, 1},
    {ubx::key::NAVSPG_DYNMODEL, 4},  // automotive
  };
  int r1 = valset(base, sizeof(base) / sizeof(base[0]));

  ubx::KV sig[] = {
    {ubx::key::SIGNAL_GPS_ENA, (mask & ubx::GNSS_GPS) ? 1u : 0u},
    {ubx::key::SIGNAL_QZSS_ENA, (mask & ubx::GNSS_GPS) ? 1u : 0u},
    {ubx::key::SIGNAL_SBAS_ENA, (mask & ubx::GNSS_GPS) ? 1u : 0u},
    {ubx::key::SIGNAL_GAL_ENA, (mask & ubx::GNSS_GAL) ? 1u : 0u},
    {ubx::key::SIGNAL_BDS_ENA, (mask & ubx::GNSS_BDS) ? 1u : 0u},
    {ubx::key::SIGNAL_GLO_ENA, (mask & ubx::GNSS_GLO) ? 1u : 0u},
  };
  int r2 = valset(sig, sizeof(sig) / sizeof(sig[0]));
  delay(300);

  ubx::KV rate[] = {
    {ubx::key::RATE_MEAS, (uint32_t)(1000 / rateHz)},
    {ubx::key::RATE_NAV, 1},
  };
  int r3 = valset(rate, 2);

  Serial.printf("[GPS] config %u Hz, masque 0x%X -> sortie:%d constellations:%d frequence:%d (1=OK 0=refuse -1=pas de reponse)\n",
                rateHz, mask, r1, r2, r3);
  curRate = rateHz; curMask = mask;
  return r1 == 1 && r3 == 1;
}

void printGpsVersion() {
  const uint8_t poll[] = {0xB5, 0x62, 0x0A, 0x04, 0x00, 0x00, 0x0E, 0x34};
  parser.hasMonVer = false;
  sendFrame(poll, sizeof(poll));
  ubx::PVT dummy;
  uint32_t t0 = millis();
  while (!parser.hasMonVer && millis() - t0 < 1000) {
    while (Serial1.available()) parser.feed((uint8_t)Serial1.read(), dummy);
    delay(2);
  }
  if (!parser.hasMonVer) { Serial.println("[GPS] pas de reponse MON-VER (puce non u-blox ou cablage ?)"); return; }
  char s[31];
  memcpy(s, parser.monVer, 30); s[30] = 0; Serial.printf("[GPS] logiciel : %s\n", s);
  memcpy(s, parser.monVer + 30, 10); s[10] = 0; Serial.printf("[GPS] materiel : %s\n", s);
  for (uint16_t i = 40; i + 30 <= parser.monVerLen; i += 30) {
    memcpy(s, parser.monVer + i, 30); s[30] = 0;
    Serial.printf("[GPS]   %s\n", s);
  }
}

// ---------- Batterie ----------
uint8_t lipoPercent(uint16_t mv) {
  // Courbe approximative d'une LiPo 1S au repos
  static const uint16_t v[] = {3300, 3500, 3600, 3700, 3750, 3800, 3850, 3900, 4000, 4100, 4200};
  static const uint8_t p[] = {0, 5, 10, 20, 30, 40, 50, 60, 75, 90, 100};
  if (mv <= v[0]) return 0;
  for (int i = 1; i < 11; i++)
    if (mv <= v[i]) return p[i - 1] + (uint8_t)((uint32_t)(p[i] - p[i - 1]) * (mv - v[i - 1]) / (v[i] - v[i - 1]));
  return 100;
}

void readBattery() {
  uint32_t sum = 0;
  for (int i = 0; i < 8; i++) sum += analogRead(PIN_VBAT);
  float vAdc = (sum / 8.0f) / 4095.0f * 2.4f;  // référence interne 2,4 V, 12 bits
  battMv = (uint16_t)(vAdc * VBAT_RATIO * 1000.0f);
  battCharging = digitalRead(PIN_CHG_STATE) == LOW;
  battPct = lipoPercent(battMv);
  // Pas de batterie branchée : tension aberrante -> 0 %
  if (battMv < 2500 || battMv > 4500) battPct = 0;
  blebas.write(battPct);
  uint8_t st[4] = {battPct, battCharging, (uint8_t)(battMv & 0xFF), (uint8_t)(battMv >> 8)};
  statusChr.write(st, 4);
  if (Bluefruit.connected()) statusChr.notify(st, 4);
}

// ---------- Bluetooth ----------
void onConnect(uint16_t conn) {
  BLEConnection* c = Bluefruit.Connection(conn);
  c->requestConnectionParameter(6);  // 7,5 ms : assez de place pour 25 positions/s
  Serial.println("[BLE] telephone connecte");
}
void onDisconnect(uint16_t, uint8_t reason) { Serial.printf("[BLE] deconnecte (raison 0x%02X)\n", reason); }

void onCmd(uint16_t, BLECharacteristic*, uint8_t* data, uint16_t len) {
  if (len >= 2) { wantRate = data[0]; wantMask = data[1]; cfgPending = true; }
}

void setupBle() {
  Bluefruit.configPrphBandwidth(BANDWIDTH_MAX);
  Bluefruit.begin();
  Bluefruit.setName(DEVICE_NAME);
  Bluefruit.setTxPower(4);
  Bluefruit.autoConnLed(false);
  Bluefruit.Periph.setConnectCallback(onConnect);
  Bluefruit.Periph.setDisconnectCallback(onDisconnect);
  Bluefruit.Periph.setConnInterval(6, 12);

  kbService.begin();

  dataChr.setProperties(CHR_PROPS_NOTIFY | CHR_PROPS_READ);
  dataChr.setPermission(SECMODE_OPEN, SECMODE_NO_ACCESS);
  dataChr.setFixedLen(20);
  dataChr.begin();

  cmdChr.setProperties(CHR_PROPS_WRITE | CHR_PROPS_WRITE_WO_RESP | CHR_PROPS_READ);
  cmdChr.setPermission(SECMODE_OPEN, SECMODE_OPEN);
  cmdChr.setFixedLen(2);
  cmdChr.setWriteCallback(onCmd);
  cmdChr.begin();

  statusChr.setProperties(CHR_PROPS_NOTIFY | CHR_PROPS_READ);
  statusChr.setPermission(SECMODE_OPEN, SECMODE_NO_ACCESS);
  statusChr.setFixedLen(4);
  statusChr.begin();

  blebas.begin();

  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  Bluefruit.Advertising.addTxPower();
  Bluefruit.Advertising.addService(kbService);
  Bluefruit.ScanResponse.addName();
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(32, 244);
  Bluefruit.Advertising.setFastTimeout(30);
  Bluefruit.Advertising.start(0);
}

// ---------- Programme principal ----------
void setup() {
  pinMode(LED_BLUE, OUTPUT);
  led(true);

  // Batterie : mesure toujours active (P0.14 à LOW), charge à 100 mA, lecture de l'état de charge
  pinMode(PIN_VBAT_ENABLE, OUTPUT); digitalWrite(PIN_VBAT_ENABLE, LOW);
  pinMode(PIN_HICHG, OUTPUT);       digitalWrite(PIN_HICHG, LOW);
  pinMode(PIN_CHG_STATE, INPUT);
  analogReference(AR_INTERNAL_2_4);
  analogReadResolution(12);

  Serial.begin(115200);
  uint32_t t0 = millis();
  while (!Serial && millis() - t0 < 1500) delay(10);  // n'attend pas si pas de PC
  Serial.println("\nKartBox (XIAO nRF52840) demarre");

  InternalFS.begin();
  loadSettings();

  forceBaud();
  if (!configureGps(curRate, curMask)) {
    Serial.println("[GPS] pas d'ACK : verifie le cablage D6/D7 et l'alimentation. Nouvel essai...");
    forceBaud();
    configureGps(curRate, curMask);
  }
  printGpsVersion();

  setupBle();
  readBattery();
  led(false);
  Serial.println("Pret. Annonce Bluetooth : " DEVICE_NAME);
}

void loop() {
  if (cfgPending) {
    cfgPending = false;
    if (wantRate != curRate || wantMask != curMask) {
      configureGps(wantRate, wantMask);
      saveSettings();
    }
  }

  ubx::PVT p;
  while (Serial1.available()) {
    if (parser.feed((uint8_t)Serial1.read(), p)) {
      lastPvt = p;
      fixCount++;
      lastFixMs = millis();
      if (Bluefruit.connected()) {
        uint8_t pkt[20];
        ubx::packBle(p, seq++, pkt);
        dataChr.notify(pkt, sizeof(pkt));
      }
    }
  }

  uint32_t now = millis();
  if (now - lastBatt >= 5000) { lastBatt = now; readBattery(); }

  // LED bleue : clignote lentement sans position, vite avec position, fixe si connecté + position OK
  bool fixOk = (now - lastFixMs < 1000) && lastPvt.fixType >= 2 && (lastPvt.flags & 1);
  if (Bluefruit.connected() && fixOk) led(true);
  else led(((now / (fixOk ? 150 : 600)) & 1) == 0);

  if (now - lastReport >= 2000) {
    float hz = fixCount * 1000.0f / (now - lastReport);
    Serial.printf("[GPS] %.1f Hz | fix %u | %u sat | +/-%.1f m | %.0f km/h | BLE %s | batt %u%% %umV%s | erreurs %lu\n",
                  hz, lastPvt.fixType, lastPvt.numSV, lastPvt.hAcc / 1000.0f, lastPvt.gSpeed * 0.0036f,
                  Bluefruit.connected() ? "oui" : "non", battPct, battMv, battCharging ? " (charge)" : "",
                  (unsigned long)parser.badChecksum);
    fixCount = 0;
    lastReport = now;
  }
}
