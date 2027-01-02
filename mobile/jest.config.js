const { app, shared, lucide } = require("./shared-paths");

module.exports = {
  preset: "jest-expo/ios",
  rootDir: app,
  roots: ["<rootDir>/__tests__"],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: {
    "^@shared/(.*)$": `${shared}/$1`,
    "^lucide-react$": lucide,
    // expo-router's test tools ask for the animation library's own stand-in, which needs the real one. Ours is simpler.
    "^react-native-reanimated/mock$": "<rootDir>/test-support/reanimated.ts",
    "^react$": "<rootDir>/node_modules/react",
    "^react/(.*)$": "<rootDir>/node_modules/react/$1",
  },
  modulePaths: ["<rootDir>/node_modules"],
};
