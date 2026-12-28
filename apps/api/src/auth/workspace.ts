import { UnauthorizedException } from "@nestjs/common";
import { z } from "zod";
import type { GoogleIdentity } from "./auth.types";

const domain = z.hostname().max(253).includes(".").regex(/[^.]$/).toLowerCase();
const identity = z.object({
  googleSub: z.string().regex(/^\S+$/),
  email: z.email(),
  hostedDomain: domain,
});

function deny(): never {
  throw new UnauthorizedException("Google Workspace registration required");
}

export function registeredOrganization(input: GoogleIdentity): string {
  const claims = identity.safeParse(input);
  if (
    !claims.success ||
    claims.data.email.split("@")[1]?.toLowerCase() !== claims.data.hostedDomain
  )
    deny();

  const organizations = new Map<string, string>();
  const ids = new Set<string>();
  for (const entry of (
    process.env["GOOGLE_WORKSPACE_ORGANIZATIONS"] ?? ""
  ).split(",")) {
    const [name, id, ...extra] = entry.split("=");
    const key = domain.safeParse(name);
    if (
      !key.success ||
      !id ||
      /\s/.test(id) ||
      extra.length ||
      organizations.has(key.data) ||
      ids.has(id)
    )
      deny();
    organizations.set(key.data, id);
    ids.add(id);
  }
  return organizations.get(claims.data.hostedDomain) ?? deny();
}
