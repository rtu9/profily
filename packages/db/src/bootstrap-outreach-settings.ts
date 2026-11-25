import { randomUUID } from "node:crypto";
import { getDatabase, disconnectDatabase } from "./database";
import { parseOutreachRuntimePolicy } from "./outreach-policy";

/**
 * Operator-only, create-only database policy bootstrap. Never invoked by
 * startup or public HTTP. Requires explicit Owner review and a separately
 * privileged connection; existing owner settings are preserved.
 */
async function main() {
  if(process.env.OUTREACH_OWNER_BOOTSTRAP_APPROVAL!=="verified-owner")
    throw new Error("owner_approval_required_for_scheduler_bootstrap");
  const values=parseOutreachRuntimePolicy(process.env);
  const db=getDatabase();
  const c=await db.pool.connect();
  let active=false;
  try{
    await c.query("BEGIN");active=true;
    const settings=[
      ["outreach.dispatcher.batch_size",values.dispatcherBatchSize],
      ["outreach.dispatcher.interval_seconds",values.dispatcherIntervalSeconds],
      ["outreach.dispatcher.run_interval_hours",values.runIntervalHours],
      ["outreach.worker.lease_seconds",values.workerLeaseSeconds],
      ["outreach.worker.max_attempts",values.workerMaxAttempts],
    ] as const;
    for(const [key,value] of settings){
      await c.query(
        `INSERT INTO app_settings
          (id,key,value_text,value_type,is_secret,created_at,updated_at)
         VALUES($1,$2,$3,'number',false,now(),now())
         ON CONFLICT(key) DO NOTHING`,
        [randomUUID(),key,String(value)],
      );
    }
    await c.query(
      `INSERT INTO audit_logs
       (id,action,target_type,metadata)
       VALUES($1,'outreach.owner_settings_bootstrap','app_settings',$2)`,
      [randomUUID(),JSON.stringify({
        method:"separately_approved_operator_cli",keys:settings.map(s=>s[0]),
      })],
    );
    await c.query("COMMIT");active=false;
    console.info("Owner-reviewed outreach settings bootstrap committed.");
  }catch(err){
    if(active){try{await c.query("ROLLBACK");}catch{}}
    throw err;
  }finally{c.release();}
}
main().catch(()=>{
  // No deployment secrets, full DSN or owner identity in error output.
  console.error("Outreach settings bootstrap refused; check Owner approval and environment.");
  process.exitCode=1;
}).finally(()=>disconnectDatabase());
