import { getDatabase } from "@app/db";
import { appSlug, fail } from "@app/shared";
import { app } from "../floci-app.js";
import { json, success } from "../http.js";

app.http("health", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "health",
  handler: async () => {
    if ((process.env.APP_MODE || process.env.NODE_ENV) === "production") {
      try {
        await getDatabase().pool.query("SELECT id FROM identities LIMIT 0");
      } catch {
        return json(503, fail("database_unavailable", "Application database is unavailable."));
      }
    }
    return success({ service: `${appSlug()}-api`, status: "ok", time: new Date().toISOString() });
  },
});
