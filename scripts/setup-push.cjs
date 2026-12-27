const fs = require("node:fs");
const { generateVAPIDKeys } = require("web-push");
const path = "apps/server/.env";
const text = fs.readFileSync(path, "utf8");
if (/^\s*VAPID_(PUBLIC|PRIVATE)_KEY[ \t]*=[ \t]*\S/m.test(text)) {
  throw new Error("VAPID key already present. Keep the same pair for existing subscriptions.");
}
const { publicKey, privateKey } = generateVAPIDKeys();
const subject = /^VAPID_SUBJECT=/m.test(text) ? "" : "VAPID_SUBJECT=https://localhost:3000\n";
fs.appendFileSync(
  path,
  "\n" + subject + "VAPID_PUBLIC_KEY=" + publicKey + "\nVAPID_PRIVATE_KEY=" + privateKey + "\n",
  { mode: 0o600 },
);
console.log("Saved the local Web Push key pair in apps/server/.env. Restart the API.");
