// Sprint 72, CC-802: the one place that says how the app reaches the website's shared code in ../src.
// The shared files sit outside this folder, so anything they import by name must come from this folder's packages: two
// copies of React fail at run time. lucide-react draws for the web; the app draws the same names as Apple's own symbols.
const path = require("node:path");

const repo = path.resolve(__dirname, "..");
module.exports = {
  app: __dirname,
  shared: path.join(repo, "src"),
  lucide: path.join(__dirname, "src/shims/lucide.ts"),
};
