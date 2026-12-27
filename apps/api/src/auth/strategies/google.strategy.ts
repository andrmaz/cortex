import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import invariant from "invariant";
import { Strategy, type Profile } from "passport-google-oauth20";
import type { GoogleIdentity } from "../auth.types";

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, "google") {
  constructor() {
    const clientID = process.env["GOOGLE_CLIENT_ID"];
    const clientSecret = process.env["GOOGLE_CLIENT_SECRET"];
    invariant(clientID, "GOOGLE_CLIENT_ID environment variable is required");
    invariant(
      clientSecret,
      "GOOGLE_CLIENT_SECRET environment variable is required",
    );

    super({
      clientID,
      clientSecret,
      callbackURL:
        process.env["GOOGLE_CALLBACK_URL"] ?? "/auth/google/callback",
      scope: ["openid", "email", "profile"],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Pick<Profile, "id" | "emails"> & {
      _json: Pick<Profile["_json"], "hd">;
    },
  ): GoogleIdentity {
    const email = profile.emails?.find((e) => e.verified === true)?.value;
    const hostedDomain = profile._json?.hd;
    if (!profile.id || !email || !hostedDomain) {
      throw new UnauthorizedException("Google Workspace identity required");
    }
    return { googleSub: profile.id, email, hostedDomain };
  }
}
