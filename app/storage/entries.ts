import type { DatabaseSync } from "node:sqlite";
import type { Entry, EntrySummary, OutputFormat } from "../domain/entry.ts";
import type { Row } from "./database.ts";

const toSummary = (row: Row): EntrySummary => ({
  id: String(row.id),
  name: String(row.name),
  slug: String(row.slug),
  published: row.published === 1,
  version: Number(row.version),
  updatedAt: String(row.updated_at),
  updatedBy: String(row.updated_by),
});

const toEntry = (row: Row): Entry => ({
  ...toSummary(row),
  description: String(row.description),
  body: String(row.body),
  outputFormat: row.output_format as OutputFormat,
  outputEnvelope: row.output_envelope === 1,
  createdAt: String(row.created_at),
});

export function entryStorage(db: DatabaseSync) {
  const list = db.prepare(
    `SELECT id, name, slug, published, version, updated_at, updated_by FROM entries
     ORDER BY updated_at DESC, id`,
  );
  const byId = db.prepare("SELECT * FROM entries WHERE id = ?");
  const bySlug = db.prepare("SELECT * FROM entries WHERE slug = ?");
  const idBySlug = db.prepare("SELECT id FROM entries WHERE slug = ?");
  const save = db.prepare(
    `INSERT INTO entries (id, slug, name, description, published, output_format, output_envelope,
       version, created_at, updated_at, updated_by, body)
     VALUES (:id, :slug, :name, :description, :published, :outputFormat, :outputEnvelope,
       :version, :createdAt, :updatedAt, :updatedBy, :body)
     ON CONFLICT (id) DO UPDATE SET
       slug = excluded.slug, name = excluded.name, description = excluded.description,
       published = excluded.published, output_format = excluded.output_format,
       output_envelope = excluded.output_envelope, version = excluded.version,
       updated_at = excluded.updated_at, updated_by = excluded.updated_by, body = excluded.body`,
  );
  const remove = db.prepare("DELETE FROM entries WHERE id = ?");

  return {
    /** 更新日時の新しい順 */
    list: (): EntrySummary[] => list.all().map(toSummary),
    find(id: string): Entry | null {
      const row = byId.get(id);
      return row ? toEntry(row) : null;
    },
    findBySlug(slug: string): Entry | null {
      const row = bySlug.get(slug);
      return row ? toEntry(row) : null;
    },
    /** slug を使っているエントリの id */
    ownerOfSlug(slug: string): string | null {
      const row = idBySlug.get(slug);
      return row ? String(row.id) : null;
    },
    save(entry: Entry): void {
      save.run({
        id: entry.id,
        slug: entry.slug,
        name: entry.name,
        description: entry.description,
        published: Number(entry.published),
        outputFormat: entry.outputFormat,
        outputEnvelope: Number(entry.outputEnvelope),
        version: entry.version,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        updatedBy: entry.updatedBy,
        body: entry.body,
      });
    },
    remove(id: string): void {
      remove.run(id);
    },
  };
}
