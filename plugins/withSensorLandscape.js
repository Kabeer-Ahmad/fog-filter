const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

/** Lets Android use the app in either landscape direction, as car mounts differ. */
module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    activity.$['android:screenOrientation'] = 'sensorLandscape';
    return mod;
  });
