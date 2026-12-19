import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth; grant usage on schema auth to authenticated; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;`);
  await db.exec(readFileSync("supabase/migrations/001_criticbill.sql", "utf8"));
  const checks = await db.exec(readFileSync("supabase/verify.sql", "utf8"));
  for (const [name, v] of Object.entries(checks.at(-1).rows[0]))
    assert.equal(v, name.endsWith("_true"), name);
  await db.exec("set role service_role");
  const submit = async () =>
    (
      await db.query(
        `select public.criticbill_submit_demo('Example','+923001234567','Shop',repeat('a',64),true,'demo@example.com','basic',true,'{"utm_source":"social"}') as data`,
      )
    ).rows[0].data.result;
  assert.equal(await submit(), "created");
  assert.equal(await submit(), "duplicate");
  await db.exec(
    "update criticbill_demo_requests set notification_status='accepted',invite_status='accepted',confirmed_at=now()",
  );
  const { rows } = await db.query("select * from criticbill_demo_requests");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].email, "demo@example.com");
  assert.ok(rows[0].marketing_at);
  assert.equal(rows[0].attribution.utm_source, "social");
  await db.exec("set role authenticated");
  assert.equal(
    (await db.query("select email from criticbill_demo_requests")).rows.length,
    0,
  );
  await db.exec("set role anon");
  await assert.rejects(
    db.query("select email from criticbill_demo_requests"),
    /permission denied/,
  );
  console.log(
    "Postgres migration, grants, insertion, duplicate, notification status and RLS checks passed.",
  );
} finally {
  await db.close();
}
