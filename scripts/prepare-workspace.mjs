import fs from "node:fs";
import path from "node:path";

// Creates the local storage layout. STORAGE_ROOT env overrides the default.
const root = process.env.STORAGE_ROOT || path.join(process.cwd(), "workspace");
for (const dir of ["uploads", "renders", "tmp"]) {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
}
console.log(`workspace ready at ${root}`);
