const { withAndroidManifest } = require('@expo/config-plugins');

function withUsbPrinter(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;

    if (!manifest.manifest['uses-feature']) {
      manifest.manifest['uses-feature'] = [];
    }

    const alreadyHasUsbHost = manifest.manifest['uses-feature'].some(
      (f) => f.$['android:name'] === 'android.hardware.usb.host'
    );

    if (!alreadyHasUsbHost) {
      manifest.manifest['uses-feature'].push({
        $: {
          'android:name': 'android.hardware.usb.host',
          'android:required': 'false',
        },
      });
    }

    return config;
  });
}

module.exports = withUsbPrinter;