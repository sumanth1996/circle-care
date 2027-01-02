const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { app, shared, lucide } = require("./shared-paths");

const config = getDefaultConfig(app);
config.watchFolders = [...(config.watchFolders ?? []), shared];
config.resolver.nodeModulesPaths = [path.join(app, "node_modules")];

const before = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  const next = before ?? context.resolveRequest;
  if (name.startsWith("@shared/")) return next(context, path.join(shared, name.slice("@shared/".length)), platform);
  if (name === "lucide-react") return { type: "sourceFile", filePath: lucide };
  // A package named in the shared code is looked up from this folder, as if the app had asked for it.
  const fromShared = context.originModulePath.startsWith(shared + path.sep);
  if (fromShared && !name.startsWith(".") && !path.isAbsolute(name)) return next({ ...context, originModulePath: path.join(app, "package.json") }, name, platform);
  return next(context, name, platform);
};

module.exports = config;
