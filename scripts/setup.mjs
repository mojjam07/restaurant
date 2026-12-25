import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const file = "apps/api/.env";
if (existsSync(file)) console.log(file + " already exists, left unchanged.");
else {
  const password = randomBytes(9).toString("base64url");
  writeFileSync(file, readFileSync(file + ".example", "utf8").replace("JWT_SECRET=", "JWT_SECRET=" + randomBytes(32).toString("hex")).replace("SEED_PASSWORD=", "SEED_PASSWORD=" + password));
  console.log(`Created ${file}\nStaff password for super@demo.ng: ${password}`);
}
