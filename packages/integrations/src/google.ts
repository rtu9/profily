import { OAuth2Client } from "google-auth-library";

import type { GoogleIntegration } from "./types";

export function createGoogleIntegration(client = new OAuth2Client()): GoogleIntegration {
  return {
    async verifyIdToken(tokens) {
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token ?? "",
      });
      const payload = ticket.getPayload();

      return {
        sub: payload?.sub ?? null,
        email: payload?.email ?? null,
        name: payload?.name ?? null,
        picture: payload?.picture ?? null,
      };
    },
  };
}
