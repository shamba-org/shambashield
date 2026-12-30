import { z } from "zod";
import {
  hex32Schema,
  isoUtcTimestampSchema,
  uuidSchema,
} from "./common.ts";

export const weatherRoleSchema = z.enum(["primary", "check"]);
export const observationStatusSchema = z.enum(["proposed", "challenged", "finalized", "failed"]);

export const weatherObservationSchema = z
  .object({
    id: uuidSchema,
    batchId: uuidSchema,
    role: weatherRoleSchema,
    source: z.string().min(1).max(64),
    gridCellId: z.string().min(1).max(64),
    seasonStart: isoUtcTimestampSchema,
    seasonEnd: isoUtcTimestampSchema,
    rainfallMmX100: z.number().int().min(0),
    expectedDays: z.number().int().min(1),
    observedDays: z.number().int().min(0),
    rawUri: z.string().min(1),
    rawSha256: hex32Schema,
    datasetVersion: z.string().min(1).max(64),
    computedAt: isoUtcTimestampSchema,
    createdAt: isoUtcTimestampSchema,
  })
  .refine((value) => value.observedDays <= value.expectedDays, {
    path: ["observedDays"],
    message: "Observed days cannot exceed expected days.",
  });

export const oracleProposalSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  rainfallMmX100: z.number().int().min(0),
  dataHash: hex32Schema,
  observedAt: isoUtcTimestampSchema,
  signatures: z.array(z.string().min(1)).min(2).max(3),
  txHash: z.string().nullable(),
  proposedAt: isoUtcTimestampSchema.nullable(),
  challengeDeadline: isoUtcTimestampSchema.nullable(),
  status: observationStatusSchema,
  createdAt: isoUtcTimestampSchema,
});

export type WeatherObservation = z.infer<typeof weatherObservationSchema>;
export type OracleProposal = z.infer<typeof oracleProposalSchema>;
