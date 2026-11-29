// Config plugin owned by the `release` role.
// Removes native capabilities that libraries add by default but Chrono Karting does not use,
// so the store review sees only what the app really needs.
const { withInfoPlist } = require('expo/config-plugins');

/** Background modes the app actually uses: GPS during a session and the KartBox BLE link. */
const ALLOWED_BACKGROUND_MODES = ['location', 'bluetooth-central'];

const withReleaseHardening = (config) =>
  withInfoPlist(config, (cfg) => {
    const plist = cfg.modResults;

    // expo-task-manager is autolinked and always adds `fetch`; we never use background fetch.
    if (Array.isArray(plist.UIBackgroundModes)) {
      plist.UIBackgroundModes = plist.UIBackgroundModes.filter((mode) =>
        ALLOWED_BACKGROUND_MODES.includes(mode),
      );
    }

    // No arbitrary HTTP loads: map tiles are HTTPS. Local networking stays allowed for the dev client.
    plist.NSAppTransportSecurity = {
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: true,
    };

    return cfg;
  });

module.exports = withReleaseHardening;
