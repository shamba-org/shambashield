import { fileURLToPath } from "node:url";
import { parseWorkerEnv } from "./env.ts";
import { JOB_NAMES } from "./lib/jobs.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const env = parseWorkerEnv();

// Scaffold status: no queue is started and no job is scheduled yet.
console.log(
  JSON.stringify({
    level: "info",
    service: "worker",
    message: "Worker scaffold started. No jobs are scheduled yet.",
    network: env.STELLAR_NETWORK,
    knownJobs: Object.values(JOB_NAMES),
  }),
);

export { env };
