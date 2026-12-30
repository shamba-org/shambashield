import { NotImplementedError } from "@shambashield/shared";

export interface OpsAlertInput {
  code: string;
  message: string;
  severity: "info" | "warning" | "critical";
  entityId?: string;
}

/** Send an operations alert. Never include PII or secrets in the alert text. */
export async function sendOpsAlert(_alert: OpsAlertInput): Promise<never> {
  throw new NotImplementedError("sendOpsAlert");
}
