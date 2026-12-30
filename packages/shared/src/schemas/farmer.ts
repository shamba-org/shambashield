import { z } from "zod";
import {
  isoUtcTimestampSchema,
  phoneE164Schema,
  stellarAccountAddressSchema,
  uuidSchema,
} from "./common.ts";

export const farmerStatusSchema = z.enum(["active", "inactive"]);
export const consentMethodSchema = z.enum(["oral", "written", "agent_assisted"]);
export const payoutAccountStatusSchema = z.enum(["active", "replaced"]);

export const coordinatesSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
});

export const farmerConsentInputSchema = z.object({
  version: z.string().min(1).max(32),
  language: z.string().min(2).max(32),
  method: consentMethodSchema,
  capturedAt: isoUtcTimestampSchema,
});

/** Input for one farmer. Names and phone numbers are encrypted before storage. */
export const farmerInputSchema = z.object({
  externalRef: z.string().trim().min(1).max(64),
  fullName: z.string().trim().min(1).max(200),
  phone: phoneE164Schema,
  lat: coordinatesSchema.shape.lat,
  lon: coordinatesSchema.shape.lon,
  payoutAddress: stellarAccountAddressSchema,
  payoutProvider: z.string().trim().min(1).max(64),
  consent: farmerConsentInputSchema,
});

/** Stored farmer record. PII columns hold ciphertext, never plain text. */
export const farmerSchema = z.object({
  id: uuidSchema,
  orgId: uuidSchema,
  externalRef: z.string(),
  fullNameEnc: z.string(),
  phoneEnc: z.string(),
  phoneHash: z.string(),
  lat: z.string(),
  lon: z.string(),
  gridCellId: z.string(),
  status: farmerStatusSchema,
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema,
});

/** Safe API view. Phone is masked unless the caller has an explicit permission. */
export const farmerMaskedSchema = z.object({
  id: uuidSchema,
  orgId: uuidSchema,
  externalRef: z.string(),
  displayName: z.string(),
  maskedPhone: z.string(),
  gridCellId: z.string(),
  payoutAddress: stellarAccountAddressSchema,
  payoutProvider: z.string(),
  status: farmerStatusSchema,
});

export type FarmerInput = z.infer<typeof farmerInputSchema>;
export type Farmer = z.infer<typeof farmerSchema>;
export type FarmerMasked = z.infer<typeof farmerMaskedSchema>;
