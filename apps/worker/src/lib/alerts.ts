export interface OpsAlertInput {
  code: string;
  message: string;
  severity: "info" | "warning" | "critical";
  entityId?: string;
}

export type AlertSender = (line: string) => void | Promise<void>;

const DEFAULT_SENDER: AlertSender = (line: string) => {
  console.log(line);
};

/**
 * Send an operations alert. The pilot sink is a structured log line;
 * the log pipeline routes critical lines to the ops channel.
 * Never include PII or secrets in the alert text.
 */
export async function sendOpsAlert(
  alert: OpsAlertInput,
  sender: AlertSender = DEFAULT_SENDER,
): Promise<void> {
  if (!alert.code.trim() || !alert.message.trim()) {
    throw new RangeError("alert code and message must be non-empty.");
  }
  await sender(
    JSON.stringify({
      level: alert.severity,
      service: "worker",
      code: alert.code,
      message: alert.message,
      entityId: alert.entityId ?? null,
      ts: new Date().toISOString(),
    }),
  );
}
