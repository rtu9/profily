import { appSlug } from "@app/shared";
import { app } from "@azure/functions";
import { success } from "../http.js";

app.http("health", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "health",
  handler: async () =>
    success({ service: `${appSlug()}-api`, status: "ok", time: new Date().toISOString() }),
});
