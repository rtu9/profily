import assert from "node:assert/strict";
import {test} from "node:test";
import {parseOutreachRuntimePolicy} from "../../packages/db/src/outreach-policy.js";

const base={
  OUTREACH_DISPATCHER_BATCH_SIZE:"7",
  OUTREACH_DISPATCHER_INTERVAL_SECONDS:"45",
  OUTREACH_RUN_INTERVAL_HOURS:"6",
  OUTREACH_WORKER_LEASE_SECONDS:"900",
  OUTREACH_WORKER_MAX_ATTEMPTS:"2",
};
test("owner scheduler settings must be complete and strictly positive",()=>{
  const data=parseOutreachRuntimePolicy(base);
  assert.equal(data.dispatcherBatchSize,7);
  assert.equal(data.runIntervalHours,6);
  assert.equal(data.workerLeaseSeconds,900);
  for(const key of Object.keys(base)){
    assert.throws(()=>parseOutreachRuntimePolicy({
      ...base,[key]:"10junk",
    }),/outreach_owner_settings_missing_or_invalid/);
    assert.throws(()=>parseOutreachRuntimePolicy({
      ...base,[key]:"0",
    }),/outreach_owner_settings_missing_or_invalid/);
    assert.throws(()=>parseOutreachRuntimePolicy({
      ...base,[key]:undefined,
    }),/outreach_owner_settings_missing_or_invalid/);
  }
  assert.throws(()=>parseOutreachRuntimePolicy({...base,OUTREACH_RUN_INTERVAL_HOURS:"8761"}),/outreach_owner_settings_missing_or_invalid/);
});
