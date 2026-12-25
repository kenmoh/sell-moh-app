module.exports = ({ config }) => {
  const clientIds = [
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  ].filter(Boolean);

  // Generate Google OAuth URL schemes
  const googleSchemes = clientIds.map((clientId) => {
    const clientIdSuffix = ".apps.googleusercontent.com";

    if (!clientId.endsWith(clientIdSuffix)) {
      throw new Error(
        "Google native client IDs must end with .apps.googleusercontent.com",
      );
    }

    return `com.googleusercontent.apps.${clientId.slice(
      0,
      -clientIdSuffix.length,
    )}`;
  });

  // Preserve existing URL schemes
  const existingSchemes = Array.isArray(config.scheme)
    ? config.scheme
    : config.scheme
      ? [config.scheme]
      : [];

  return {
    ...config,

    // EAS Update configuration
    runtimeVersion: {
      policy: "appVersion",
    },

    updates: {
      ...config.updates,
      url: "https://u.expo.dev/e3e82a09-5cb9-4ba4-9290-9ea62ca0234e",
    },

    // Google authentication schemes
    scheme: [...new Set([...existingSchemes, ...googleSchemes])],

    // Expo plugins
    plugins: [...(config.plugins || []), "expo-sqlite"],
  };
};

// module.exports = ({ config }) => {
//   const clientIds = [
//     process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
//     process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
//   ].filter(Boolean);

//   const googleSchemes = clientIds.map((clientId) => {
//     const clientIdSuffix = ".apps.googleusercontent.com";
//     if (!clientId.endsWith(clientIdSuffix)) {
//       throw new Error("Google native client IDs must end with .apps.googleusercontent.com");
//     }
//     return `com.googleusercontent.apps.${clientId.slice(0, -clientIdSuffix.length)}`;
//   });

//   const existingSchemes = Array.isArray(config.scheme)
//     ? config.scheme
//     : config.scheme
//       ? [config.scheme]
//       : [];

//   return {
//     ...config,
//     scheme: [...new Set([...existingSchemes, ...googleSchemes])],
//     plugins: [...(config.plugins || []), "expo-sqlite"],
//   };
// };
