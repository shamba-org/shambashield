import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { parseApiEnv } from "./env.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const env = parseApiEnv();
const app = buildApp({ logger: true });

app
  .listen({ host: env.HOST, port: env.PORT })
  .then((address) => {
    app.log.info({ address }, "ShambaShield API is listening");
  })
  .catch((error: unknown) => {
    app.log.error({ err: error }, "API failed to start");
    process.exit(1);
  });
