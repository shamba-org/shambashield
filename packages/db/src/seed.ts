import { NotImplementedError } from "@shambashield/shared";

/**
 * Seed the local database with fake farmers and fake phone numbers only.
 * This is a scaffold stub. Never run seed data against production.
 */
export async function seedFakeData(): Promise<never> {
  if (process.env["NODE_ENV"] === "production") {
    throw new Error("Refuse to run the development seed in production.");
  }
  throw new NotImplementedError("Fake data seed");
}
