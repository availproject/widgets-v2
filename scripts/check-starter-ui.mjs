import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const starterAsset =
  /(?:^|\/)(?:vite\.svg|react\.svg|logo192\.png|logo512\.png|reportWebVitals\.[jt]s)$/i;
const starterCopy =
  /Vite \+ React|reactLogo|viteLogo|Edit (?:src\/)?App\.[jt]sx? and save|Click on the Vite and React logos|Learn React|count is \{/i;
const failures = files.filter(
  (path) =>
    starterAsset.test(path) ||
    (/^(?:(?:src|demo|public|app|apps)\/.*\.(?:[cm]?[jt]sx?|html|css)|index\.html)$/.test(path) &&
      starterCopy.test(readFileSync(path, "utf8"))),
);
if (failures.length) throw new Error(`Remove starter UI from ${failures.join(", ")}`);
