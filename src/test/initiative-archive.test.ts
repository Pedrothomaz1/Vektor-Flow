// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import migration from "../../drizzle/migrations/0004_initiative_archiving.sql?raw";

let db: PGlite;
const user = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const first = "00000000-0000-0000-0000-000000000011";
const second = "00000000-0000-0000-0000-000000000012";
const denied = "00000000-0000-0000-0000-000000000013";
const foreign = "00000000-0000-0000-0000-000000000014";
const bu = "00000000-0000-0000-0000-000000000021";

describe("initiative archive bulk operation with PostgreSQL RLS", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE SCHEMA auth; CREATE ROLE anon; CREATE ROLE authenticated;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        'SELECT nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      CREATE FUNCTION user_can_see_bu(uuid, uuid) RETURNS boolean LANGUAGE sql AS 'SELECT $2 = ''${bu}''::uuid';
      CREATE TABLE initiatives(id uuid PRIMARY KEY, owner_id uuid, business_unit_id uuid,
        current_value numeric DEFAULT 42, created_at timestamptz DEFAULT now());
      GRANT SELECT, UPDATE ON initiatives TO authenticated;
      ALTER TABLE initiatives ENABLE ROW LEVEL SECURITY;
      CREATE POLICY view_initiatives ON initiatives FOR SELECT TO authenticated
        USING(user_can_see_bu(auth.uid(), business_unit_id));
      CREATE POLICY edit_initiatives ON initiatives FOR UPDATE TO authenticated USING(owner_id = auth.uid());
      ${migration}
    `);
  }, 20000);
  afterAll(async () => { await db?.close(); });
  beforeEach(async () => {
    await db.exec("RESET ROLE; TRUNCATE initiatives;");
    for (const [id, owner, unit] of [[first,user,bu],[second,user,bu],[denied,other,bu],[foreign,user,other]]) {
      await db.query("INSERT INTO initiatives(id,owner_id,business_unit_id) VALUES($1,$2,$3)", [id,owner,unit]);
    }
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec("SET ROLE authenticated;");
  });
  async function archive(ids: string[], archived: boolean) {
    return db.query("SELECT set_initiatives_archived($1::uuid[], $2) AS count", [ids, archived]);
  }
  async function checkAll() {
    await db.exec("RESET ROLE;");
    return (await db.query<{id:string;archived:boolean;current_value:number}>("SELECT id,archived,current_value FROM initiatives ORDER BY id")).rows;
  }
  it("archives multiple selected initiatives and restores them without losing progress", async () => {
    expect((await archive([first,second], true)).rows).toEqual([{count:2}]);
    const rows = await checkAll();
    expect(rows.filter(i => i.archived).map(i => i.id)).toEqual([first,second]);
    expect(rows.every(i => Number(i.current_value) === 42)).toBe(true);
    await db.exec("SET ROLE authenticated;");
    await archive([first,second], false);
    expect((await checkAll()).every(i => !i.archived)).toBe(true);
  });
  it.each([denied, foreign, "00000000-0000-0000-0000-000000000099"])("rolls back the entire batch for inaccessible initiative %s", async id => {
    await expect(archive([first,id], true)).rejects.toThrow("Nenhuma iniciativa foi alterada");
    expect((await checkAll()).every(i => !i.archived)).toBe(true);
  });
  it("rejects empty selection", async () => {
    await expect(archive([], true)).rejects.toThrow("Selecione ao menos");
  });
  it("deduplicates selected IDs", async () => {
    expect((await archive([first,first], true)).rows).toEqual([{count:1}]);
  });
});