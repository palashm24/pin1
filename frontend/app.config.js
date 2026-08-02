// Dynamic Expo config. Reads secrets from environment so they are NOT
// committed in app.json. Expo SDK 54+ auto-loads .env files at build time
// (@expo/env), so no explicit dotenv require is needed. At deployment,
// Emergent Publish injects env values.

const base = require('./app.json');

module.exports = ({ config }) => {
  const cfg = { ...(config || {}), ...base.expo };

  const iosKey = process.env.GOOGLE_MAPS_IOS_KEY || '';
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_KEY || '';

  cfg.ios = {
    ...(cfg.ios || {}),
    config: {
      ...((cfg.ios && cfg.ios.config) || {}),
      googleMapsApiKey: iosKey,
    },
  };

  cfg.android = {
    ...(cfg.android || {}),
    config: {
      ...((cfg.android && cfg.android.config) || {}),
      googleMaps: {
        ...(((cfg.android && cfg.android.config) || {}).googleMaps || {}),
        apiKey: androidKey,
      },
    },
  };

  return cfg;
};
