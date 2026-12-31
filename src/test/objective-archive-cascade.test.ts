// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import initialArchive from "../../drizzle/migrations/0001_add_objective_archiving.sql?raw";
import cascadeArchive from "../../drizzle/migrations/0003_cascade_objective_archiving.sql?raw";

const caller = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const bu = "00000000-0000-0000-0000-000000000010";
const foreignBU = "00000000-0000-0000-0000-000000000011";
const cycle = "00000000-0000-0000-0000-000000000020";
const lockedCycle = "00000000-0000-0000-0000-000000000021";
const root = "00000000-0000-0000-0000-000000000030";
const child = "00000000-0000-0000-0000-000000000031";
const grandchild = "00000000-0000-0000-0000-000000000032";
const unrelated = "00000000-0000-0000-0000-000000000033";
let db: PGlite;

async function states() {
  return (await db.query<{ id: string; archived: boolean; progress: number }>(
    "SELECT id, archived, progress FROM objectives ORDER BY id",
  )).rows;
}

describe("objective archive cascade (actual PostgreSQL triggers)", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE SCHEMA auth;
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        'SELECT nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      CREATE FUNCTION has_role(uuid, text) RETURNS boolean LANGUAGE sql AS 'SELECT false';
      CREATE FUNCTION user_can_see_bu(uuid, uuid) RETURNS boolean LANGUAGE sql AS
        'SELECT $2 = ''${bu}''::uuid';
      CREATE TABLE cycles (id uuid PRIMARY KEY, locked boolean);
      CREATE TABLE change_requests (objective_id uuid, status text, expires_at timestamptz);
      CREATE TABLE objectives (id uuid PRIMARY KEY, owner_id uuid, parent_objective_id uuid,
        business_unit_id uuid, cycle_id uuid, progress int, created_at timestamptz DEFAULT now());
      ${initialArchive}
      ${cascadeArchive}
    `);
  }, 20000);
  afterAll(async () => { await db?.close(); });
  beforeEach(async () => {
    await db.exec("TRUNCATE objectives, cycles, change_requests;");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [caller]);
    await db.query("INSERT INTO cycles VALUES ($1, false), ($2, true)", [cycle, lockedCycle]);
    for (const [id, parent, owner] of [
      [root, null, caller], [child, root, other], [grandchild, child, other], [unrelated, null, caller],
    ]) {
      await db.query("INSERT INTO objectives(id, parent_objective_id, owner_id, business_unit_id, cycle_id, progress) VALUES ($1,$2,$3,$4,$5,80)",
        [id, parent, owner, bu, cycle]);
    }
  });

  it("archives children and grandchildren with other owners, without affecting unrelated OKRs or progress", async () => {
    await db.query("UPDATE objectives SET archived = true WHERE id = $1", [root]);
    expect(await states()).toEqual([
      { id: root, archived: true, progress: 80 },
      { id: child, archived: true, progress: 80 },
      { id: grandchild, archived: true, progress: 80 },
      { id: unrelated, archived: false, progress: 80 },
    ]);
  });

  it("rolls back the whole archive if a descendant belongs to an inaccessible BU", async () => {
    await db.query("UPDATE objectives SET business_unit_id = $1 WHERE id = $2", [foreignBU, grandchild]);
    await expect(db.query("UPDATE objectives SET archived = true WHERE id = $1", [root])).rejects.toThrow("permissão");
    expect((await states()).every(o => !o.archived)).toBe(true);
  });

  it("rolls back the whole archive if a descendant has a locked cycle without approval", async () => {
    await db.query("UPDATE objectives SET cycle_id = $1 WHERE id = $2", [lockedCycle, child]);
    await expect(db.query("UPDATE objectives SET archived = true WHERE id = $1", [root])).rejects.toThrow("Ciclo travado");
    expect((await states()).every(o => !o.archived)).toBe(true);
  });

  it("does not let another owner archive the root", async () => {
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [other]);
    await expect(db.query("UPDATE objectives SET archived = true WHERE id = $1", [root])).rejects.toThrow("permissão");
    expect((await states()).every(o => !o.archived)).toBe(true);
  });

  it("restores only the selected objective, keeping descendant history archived", async () => {
    await db.query("UPDATE objectives SET archived = true WHERE id = $1", [root]);
    await db.query("UPDATE objectives SET archived = false WHERE id = $1", [root]);
    const result = await states();
    expect(result.find(o => o.id === root)?.archived).toBe(false);
    expect(result.find(o => o.id === child)?.archived).toBe(true);
    expect(result.find(o => o.id === grandchild)?.archived).toBe(true);
  });

  it("reaches active grandchildren even through a previously archived child", async () => {
    // Represents data created under the previous non-cascading behavior.
    await db.exec("ALTER TABLE objectives DISABLE TRIGGER cascade_objective_archiving");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [other]);
    await db.query("UPDATE objectives SET archived = true WHERE id = $1", [child]);
    await db.exec("ALTER TABLE objectives ENABLE TRIGGER cascade_objective_archiving");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [caller]);
    await db.query("UPDATE objectives SET archived = true WHERE id = $1", [root]);
    expect((await states()).filter(o => o.id !== unrelated).every(o => o.archived)).toBe(true);
  });
});