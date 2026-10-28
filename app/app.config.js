// app.json is the config. EXPO_GO_PREVIEW=1 marks an EAS Update for Expo Go (its SDK runtime), so it can be
// opened on a phone without the dev server: `EXPO_GO_PREVIEW=1 npx eas-cli update --channel expo-go`. Store builds keep the app-version runtime.
module.exports = ({ config }) =>
  process.env.EXPO_GO_PREVIEW === '1' ? { ...config, runtimeVersion: `exposdk:${config.sdkVersion ?? '58.0.0'}` } : config;
