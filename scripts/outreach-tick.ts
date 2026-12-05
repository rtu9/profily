import { pathToFileURL } from "node:url";
import { dispatchOutreachTick, runOutreachCycle } from "./outreach-cycle.js";

export { dispatchOutreachTick, runOutreachCycle };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = process.argv.includes("--consume") ? runOutreachCycle : dispatchOutreachTick;
  run(process.env).then(
    (result) => console.log(JSON.stringify(result)),
    () => {
      console.error("Outreach scheduler invocation failed");
      process.exitCode = 1;
    },
  );
}
