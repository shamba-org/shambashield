import { z } from "zod";

export const uuidSchema = z.uuid();
export const isoUtcTimestampSchema = z
  .string()
  .refine(
    (value) => value.endsWith("Z") && !Number.isNaN(Date.parse(value)),
    "Must be an ISO 8601 UTC timestamp.",
  );
export const uintStringSchema = z
  .string()
  .regex(/^(0|[1-9]\d*)$/, "Must be an unsigned integer string.");
export const nonNegativeStroopsSchema = uintStringSchema;
export const positiveStroopsSchema = uintStringSchema.refine(
  (value) => BigInt(value) > 0n,
  "Amount must be greater than zero.",
);
export const hex32Schema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "Must be 64 lowercase hex characters.");
export const stellarAccountAddressSchema = z
  .string()
  .regex(/^G[A-Z2-7]{55}$/, "Must be a Stellar account address.");
export const phoneE164Schema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Must be an E.164 phone number.");
