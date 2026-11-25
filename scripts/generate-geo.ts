import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import geo from "bangladesh-geo-data";

const __dirname = dirname(fileURLToPath(import.meta.url));
const output = resolve(__dirname, "../src/db/seed-data/geo.json");

const data = {
  divisions: geo.getAllDivisions(),
  districts: geo.getAllDistricts(),
  upazilas: geo.getAllUpazilas(),
};

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(data, null, 2)}\n`, "utf8");

console.log(
  `Wrote ${data.divisions.length} divisions, ${data.districts.length} districts, ${data.upazilas.length} upazilas to ${output}`,
);
