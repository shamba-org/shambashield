import { NotImplementedError } from "@shambashield/shared";
import type { FarmerInput } from "@shambashield/shared";

export async function createFarmer(
  _orgId: string,
  _input: FarmerInput,
): Promise<never> {
  throw new NotImplementedError("createFarmer");
}

export async function importFarmers(
  _orgId: string,
  _csv: string,
): Promise<never> {
  throw new NotImplementedError("importFarmers");
}
