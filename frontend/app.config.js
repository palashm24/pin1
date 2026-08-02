// Dynamic Expo config. Reads secrets from environment so they are NOT
// committed in app.json. At build time (Emergent Publish), env values are
// injected by the deployer.
require('dotenv').config();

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
