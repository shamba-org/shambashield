import { NotImplementedError } from "@shambashield/shared";

/** Auth.js session helper. Invite-only email magic link is not wired yet. */
export async function getSession(): Promise<never> {
  throw new NotImplementedError("Web auth session");
}
