import type { DatabaseSync } from "node:sqlite";
import type { Entry, EntrySummary, OutputFormat } from "../domain/entry.ts";
import type { PublishedContent } from "../domain/output.ts";
import type { Row } from "./database.ts";

const toSummary = (row: Row): EntrySummary => ({
  id: String(row.id),
  name: String(row.name),
  slug: String(row.slug),
  version: Number(row.version),
  publishedVersion: row.published_version === null ? null : Number(row.published_version),
  owner: String(row.owner),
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
    `SELECT e.id, name, slug, e.version, p.version AS published_version, owner, updated_at, updated_by
     FROM entries e LEFT JOIN published_versions p ON p.entry_id = e.id
     ORDER BY updated_at DESC, e.id`,
  );
  const byId = db.prepare(
    `SELECT e.*, p.version AS published_version
     FROM entries e LEFT JOIN published_versions p ON p.entry_id = e.id WHERE e.id = ?`,
  );
  const publishedBySlug = db.prepare(
    `SELECT e.id, slug, output_format, output_envelope, p.version, p.saved_at, p.body
     FROM entries e JOIN published_versions p ON p.entry_id = e.id WHERE slug = ?`,
  );
  const ownerById = db.prepare("SELECT owner FROM entries WHERE id = ?");
  const idBySlug = db.prepare("SELECT id FROM entries WHERE slug = ?");
  const save = db.prepare(
    `INSERT INTO entries (id, slug, name, description, owner, output_format, output_envelope,
       version, created_at, updated_at, updated_by, body)
     VALUES (:id, :slug, :name, :description, :owner, :outputFormat, :outputEnvelope,
       :version, :createdAt, :updatedAt, :updatedBy, :body)
     ON CONFLICT (id) DO UPDATE SET
       slug = excluded.slug, name = excluded.name, description = excluded.description,
       owner = excluded.owner, output_format = excluded.output_format,
       output_envelope = excluded.output_envelope, version = excluded.version,
       updated_at = excluded.updated_at, updated_by = excluded.updated_by, body = excluded.body`,
  );
  const remove = db.prepare("DELETE FROM entries WHERE id = ?");
  const publish = db.prepare(
    `INSERT INTO published_versions (entry_id, version, saved_at, body) VALUES (?, ?, ?, ?)
     ON CONFLICT (entry_id) DO UPDATE SET
       version = excluded.version, saved_at = excluded.saved_at, body = excluded.body`,
  );
  const unpublish = db.prepare("DELETE FROM published_versions WHERE entry_id = ?");

  return {
    /** 更新日時の新しい順 */
    list: (): EntrySummary[] => list.all().map(toSummary),
    find(id: string): Entry | null {
      const row = byId.get(id);
      return row ? toEntry(row) : null;
    },
    /** 本文を読まずに、担当者だけを求める */
    ownerOf(id: string): string | null {
      const row = ownerById.get(id);
      return row ? String(row.owner) : null;
    },
    /** 公開中のエントリの、公開エンドポイントが返す内容 */
    findPublished(slug: string): (PublishedContent & { id: string }) | null {
      const row = publishedBySlug.get(slug);
      if (!row) return null;
      return {
        id: String(row.id),
        slug: String(row.slug),
        version: Number(row.version),
        updatedAt: String(row.saved_at),
        body: String(row.body),
        outputFormat: row.output_format as OutputFormat,
        outputEnvelope: row.output_envelope === 1,
      };
    },
    /** slug を使っているエントリの id */
    idOfSlug(slug: string): string | null {
      const row = idBySlug.get(slug);
      return row ? String(row.id) : null;
    },
    /** 公開版が現在の version なら、その内容を公開版として写す。それより前の公開版には触れない。 */
    save(entry: Entry): void {
      save.run({
        id: entry.id,
        slug: entry.slug,
        name: entry.name,
        description: entry.description,
        owner: entry.owner,
        outputFormat: entry.outputFormat,
        outputEnvelope: Number(entry.outputEnvelope),
        version: entry.version,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        updatedBy: entry.updatedBy,
        body: entry.body,
      });
      if (entry.publishedVersion === null) unpublish.run(entry.id);
      else if (entry.publishedVersion === entry.version) {
        publish.run(entry.id, entry.version, entry.updatedAt, entry.body);
      }
    },
    remove(id: string): void {
      remove.run(id);
    },
  };
}
