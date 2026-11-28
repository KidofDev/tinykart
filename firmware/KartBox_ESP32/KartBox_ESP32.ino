// KartBox — boîtier GPS 10/25 Hz pour chrono de karting
// ESP32 (testé pour ESP32-C3 SuperMini, marche sur tout ESP32 avec Bluetooth LE)
// + module GPS u-blox M10 (ex. HGLRC M100 Mini).
//
// Le boîtier configure le GPS, lit les positions (UBX-NAV-PVT) et les envoie
// au téléphone en Bluetooth Low Energy. L'appli Chrono Karting fait le reste.
//
// Arduino IDE : carte "ESP32C3 Dev Module" (ou ta carte ESP32), option
// "USB CDC On Boot: Enabled" pour voir les messages sur le moniteur série.

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <Preferences.h>
#include "ubx.h"

// ---------- Câblage (à adapter à ta carte) ----------
// ESP32-C3 SuperMini : RX = GPIO4, TX = GPIO5, LED = GPIO8
// ESP32 DevKit classique : mets RX = 16, TX = 17, LED = 2 (et LED_ACTIVE_LOW à false)
#define GPS_RX_PIN 4        // reçoit le fil TX du GPS
#define GPS_TX_PIN 5        // va sur le fil RX du GPS
#define LED_PIN 8
#define LED_ACTIVE_LOW true

#define DEVICE_NAME "KartBox"
#define GPS_BAUD 115200

// UUID Bluetooth (doivent être identiques dans l'appli)
#define SVC_UUID  "8f1e0001-6b5d-4c2e-9a1f-4b6172744278"
#define DATA_UUID "8f1e0002-6b5d-4c2e-9a1f-4b6172744278"   // notifications : positions
#define CMD_UUID  "8f1e0003-6b5d-4c2e-9a1f-4b6172744278"   // écriture : [fréquence Hz, masque GNSS]

HardwareSerial GPS(1);
ubx::Parser parser;
Preferences prefs;

BLEServer* server = nullptr;
BLECharacteristic* dataChr = nullptr;
volatile bool bleConnected = false;

volatile bool cfgPending = false;
volatile uint8_t wantRate = 10, wantMask = ubx::GNSS_GPS | ubx::GNSS_GAL | ubx::GNSS_BDS;
uint8_t curRate = 10, curMask = ubx::GNSS_GPS | ubx::GNSS_GAL | ubx::GNSS_BDS;

uint8_t seq = 0;
uint32_t fixCount = 0, lastReport = 0, lastFixMs = 0;
ubx::PVT lastPvt = {};

void led(bool on) { digitalWrite(LED_PIN, (on ^ LED_ACTIVE_LOW) ? HIGH : LOW); }

// ---------- Envoi de configuration au GPS ----------
void sendFrame(const uint8_t* f, size_t n) { GPS.write(f, n); GPS.flush(); }

// Attend l'ACK d'un VALSET. Retourne 1 = ACK, 0 = NAK, -1 = rien reçu.
int waitAck(uint32_t timeoutMs) {
  parser.ack = 0xFF;
  ubx::PVT dummy;
  uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    while (GPS.available()) {
      parser.feed((uint8_t)GPS.read(), dummy);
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

// Met le port série du GPS à GPS_BAUD quelle que soit sa vitesse actuelle
void forceBaud() {
  const uint32_t bauds[] = {9600, 38400, 57600, 115200, 230400, 460800};
  ubx::KV kv[] = {{ubx::key::UART1_BAUDRATE, GPS_BAUD}};
  uint8_t f[32];
  size_t len = ubx::valset(kv, 1, f);
  for (uint32_t b : bauds) {
    GPS.begin(b, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);
    delay(60);
    sendFrame(f, len);
    delay(60);
  }
  GPS.begin(GPS_BAUD, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);
  delay(100);
  while (GPS.available()) GPS.read();
}

bool configureGps(uint8_t rateHz, uint8_t mask) {
  if (rateHz < 1) rateHz = 1;
  if (rateHz > 25) rateHz = 25;
  if (!(mask & 0x0F)) mask = ubx::GNSS_GPS;

  // 1) Protocole et sortie : UBX seul, NAV-PVT à chaque position, modèle "voiture"
  ubx::KV base[] = {
    {ubx::key::UART1INPROT_UBX, 1},
    {ubx::key::UART1OUTPROT_UBX, 1},
    {ubx::key::UART1OUTPROT_NMEA, 0},
    {ubx::key::MSGOUT_NAV_PVT_UART1, 1},
    {ubx::key::NAVSPG_DYNMODEL, 4},
  };
  int r1 = valset(base, sizeof(base) / sizeof(base[0]));

  // 2) Constellations (le GPS redémarre son suivi : quelques secondes sans position)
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

  // 3) Fréquence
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

// Demande la version du GPS (UBX-MON-VER) et l'affiche : utile pour repérer une fausse puce.
// Une vraie u-blox répond avec "ROM SPG x.xx" / "FWVER=..." et "MOD=NEO-M9N" ou "MOD=MAX-M10S"...
void printGpsVersion() {
  const uint8_t poll[] = {0xB5, 0x62, 0x0A, 0x04, 0x00, 0x00, 0x0E, 0x34};
  parser.hasMonVer = false;
  sendFrame(poll, sizeof(poll));
  ubx::PVT dummy;
  uint32_t t0 = millis();
  while (!parser.hasMonVer && millis() - t0 < 1000) {
    while (GPS.available()) parser.feed((uint8_t)GPS.read(), dummy);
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

// ---------- Bluetooth ----------
class ServerCb : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { bleConnected = true; Serial.println("[BLE] telephone connecte"); }
  void onDisconnect(BLEServer*) override {
    bleConnected = false;
    Serial.println("[BLE] deconnecte, nouvelle annonce");
    BLEDevice::startAdvertising();
  }
};

class CmdCb : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    auto v = c->getValue();  // std::string (core 2.x) ou String (core 3.x)
    if (v.length() >= 2) {
      wantRate = (uint8_t)v[0];
      wantMask = (uint8_t)v[1];
      cfgPending = true;  // appliqué dans loop(), pas dans la tâche Bluetooth
    }
  }
};

void setupBle() {
  BLEDevice::init(DEVICE_NAME);
  server = BLEDevice::createServer();
  server->setCallbacks(new ServerCb());
  BLEService* svc = server->createService(SVC_UUID);
  dataChr = svc->createCharacteristic(DATA_UUID, BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ);
  dataChr->addDescriptor(new BLE2902());
  BLECharacteristic* cmd = svc->createCharacteristic(CMD_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_READ);
  cmd->setCallbacks(new CmdCb());
  svc->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SVC_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}

// ---------- Programme principal ----------
void setup() {
  pinMode(LED_PIN, OUTPUT);
  led(true);
  Serial.begin(115200);
  delay(300);
  Serial.println("\nKartBox demarre");

  prefs.begin("kartbox", false);
  curRate = prefs.getUChar("rate", 10);
  curMask = prefs.getUChar("mask", ubx::GNSS_GPS | ubx::GNSS_GAL | ubx::GNSS_BDS);

  forceBaud();
  if (!configureGps(curRate, curMask)) {
    Serial.println("[GPS] pas d'ACK : verifie le cablage TX/RX et l'alimentation. Nouvel essai...");
    forceBaud();
    configureGps(curRate, curMask);
  }
  printGpsVersion();

  setupBle();
  led(false);
  Serial.println("Pret. Annonce Bluetooth : " DEVICE_NAME);
}

void loop() {
  if (cfgPending) {
    cfgPending = false;
    if (wantRate != curRate || wantMask != curMask) {
      configureGps(wantRate, wantMask);
      prefs.putUChar("rate", curRate);
      prefs.putUChar("mask", curMask);
    }
  }

  ubx::PVT p;
  while (GPS.available()) {
    if (parser.feed((uint8_t)GPS.read(), p)) {
      lastPvt = p;
      fixCount++;
      lastFixMs = millis();
      if (bleConnected) {
        uint8_t pkt[20];
        ubx::packBle(p, seq++, pkt);
        dataChr->setValue(pkt, sizeof(pkt));
        dataChr->notify();
      }
    }
  }

  // LED : clignote vite si position valide, lentement sinon ; fixe si téléphone connecté et position OK
  uint32_t now = millis();
  bool fixOk = (now - lastFixMs < 1000) && lastPvt.fixType >= 2 && (lastPvt.flags & 1);
  if (bleConnected && fixOk) led(true);
  else led(((now / (fixOk ? 150 : 600)) & 1) == 0);

  if (now - lastReport >= 2000) {
    float hz = fixCount * 1000.0f / (now - lastReport);
    Serial.printf("[GPS] %.1f Hz | fix %u | %u sat | +/-%.1f m | %.0f km/h | BLE %s | erreurs %lu\n",
                  hz, lastPvt.fixType, lastPvt.numSV, lastPvt.hAcc / 1000.0f,
                  lastPvt.gSpeed * 0.0036f, bleConnected ? "oui" : "non", (unsigned long)parser.badChecksum);
    fixCount = 0;
    lastReport = now;
  }
}
