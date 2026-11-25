import assert from "node:assert/strict";
import test from "node:test";
import { requireLocalQueueConnection, requireLocalPostgresConnection, deploymentValidationEnvironment } from "./deployment-validation.js";

test("queue validation refuses remote endpoints, duplicate keys and embedded credentials", () => {
  for(const input of [
    "QueueEndpoint=http://127.0.0.1:4578/a;queueendpoint=https://prod.example.com/b;",
    "QueueEndpoint=https://prod.example.com/a;",
    "QueueEndpoint=http://user:secret@localhost/a;",
    "QueueEndpoint=ftp://localhost/a;",
    "QueueEndpoint=http://localhost/a?redirect=https://prod.example.com;",
  ]) assert.throws(()=>requireLocalQueueConnection(input),/validation_storage_must_be_local/);
  requireLocalQueueConnection("QueueEndpoint=http://127.0.0.1:4578/devstoreaccount1-queue;");
  requireLocalQueueConnection("QueueEndpoint=http://floci-az:4577/devstoreaccount1-queue;");
});
test("database validation refuses remote and query override targets", () => {
  for(const input of ["postgresql://host.example/app","postgresql://127.0.0.1/app?host=remote.example","postgresql://127.0.0.1/"])
    assert.throws(()=>requireLocalPostgresConnection(input),/validation_database_must_be_local/);
  requireLocalPostgresConnection("postgresql://postgres:fixture@127.0.0.1:5432/app");
});
test("child environment never copies production provider keys", () => {
  const env=deploymentValidationEnvironment({LOCAL_VALIDATION_DATABASE_URL:"postgresql://postgres@127.0.0.1/app",
    LOCAL_VALIDATION_STORAGE_CONNECTION_STRING:"QueueEndpoint=http://127.0.0.1:4578/a;",GMAIL_TOKEN:"secret",AGENTORBIT_API_KEY:"secret"});
  assert.equal(env.GMAIL_TOKEN,undefined);assert.equal(env.AGENTORBIT_API_KEY,undefined);assert.equal(env.APP_MODE,"test");
});
