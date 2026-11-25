export type OutreachRuntimePolicy = {
  dispatcherBatchSize: number;
  dispatcherIntervalSeconds: number;
  runIntervalHours: number;
  workerLeaseSeconds: number;
  workerMaxAttempts: number;
};

const REQUIRED_POLICY_ENV = [
  ["dispatcherBatchSize","OUTREACH_DISPATCHER_BATCH_SIZE"],
  ["dispatcherIntervalSeconds","OUTREACH_DISPATCHER_INTERVAL_SECONDS"],
  ["runIntervalHours","OUTREACH_RUN_INTERVAL_HOURS"],
  ["workerLeaseSeconds","OUTREACH_WORKER_LEASE_SECONDS"],
  ["workerMaxAttempts","OUTREACH_WORKER_MAX_ATTEMPTS"],
] as const;

export function parseOutreachRuntimePolicy(
  env: Record<string,string|undefined>,
): OutreachRuntimePolicy {
  const values: Record<string,number>={};
  for(const [key,name] of REQUIRED_POLICY_ENV){
    const raw=env[name];
    if(typeof raw!=="string"||!/^[1-9][0-9]*$/.test(raw))
      throw new Error("outreach_owner_settings_missing_or_invalid");
    const value=Number(raw);
    if(!Number.isSafeInteger(value)||(key==="runIntervalHours"&&value>8760))
      throw new Error("outreach_owner_settings_missing_or_invalid");
    values[key]=value;
  }
  return values as OutreachRuntimePolicy;
}
