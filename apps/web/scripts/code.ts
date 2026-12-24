/**
 * Shows the code an authenticator app would show, for trying the workshop without a phone.
 *   pnpm --filter @atelier/web code <setup key>
 */
import { totp } from "../e2e/totp.ts";

const key = process.argv.slice(2).join("");
if (!key) throw new Error("Add the setup key that the workshop shows.");
console.log(totp(key));
