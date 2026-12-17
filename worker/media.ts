// Galerie : fichiers dans R2 (binding MEDIA), liste dans la table D1 `media`.
//   GET    /media/<key>            sert un fichier (avec Range, pour avancer dans une vidéo)
//   GET    /api/media              liste publique
//   PUT    /api/media/file?key=    envoie un fichier, corps brut, content-type du fichier (clé INGEST_KEY)
//   POST   /api/media              enregistre ou met à jour des fiches [{key, kind, game, …}] (clé INGEST_KEY)
//   DELETE /api/media?key=         supprime une fiche, son fichier et sa miniature (clé INGEST_KEY)

import type { MediaItem, MediaResponse } from "../src/lib/media";
import { fetchYoutube } from "./youtube";

interface MediaRow {
  key: string;
  kind: "image" | "video";
  game: string;
  title: string | null;
  taken_at: string | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  size: number | null;
  poster_key: string | null;
}

const mediaUrl = (key: string) => `/media/${key.split("/").map(encodeURIComponent).join("/")}`;

/** Clé R2 acceptée : lettres, chiffres, - _ . et /, sans « .. ». */
export function validKey(key: string | null): key is string {
  return !!key && key.length <= 300 && /^[A-Za-z0-9][A-Za-z0-9._\-/]*$/.test(key) && !key.includes("..") && !key.includes("//");
}

export async function readMedia(db: D1Database, storage: boolean, ctx: ExecutionContext): Promise<MediaResponse> {
  const { results } = await db
    .prepare("SELECT key, kind, game, title, taken_at, width, height, duration, size, poster_key FROM media ORDER BY taken_at DESC, key DESC")
    .all<MediaRow>();
  const items: MediaItem[] = results.map((r) => ({
    key: r.key,
    kind: r.kind,
    game: r.game,
    title: r.title,
    takenAt: r.taken_at,
    width: r.width,
    height: r.height,
    duration: r.duration,
    size: r.size,
    url: mediaUrl(r.key),
    poster: r.poster_key ? mediaUrl(r.poster_key) : null,
  }));
  const youtube = await fetchYoutube(ctx, [...new Set(items.map((i) => i.game))]);
  const all = [...youtube, ...items].sort((a, b) => (b.takenAt ?? "").localeCompare(a.takenAt ?? ""));
  return { storage, items: all };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Enregistre les fiches envoyées. Chaque fichier (et sa miniature) doit déjà être dans R2. */
export async function upsertMedia(db: D1Database, bucket: R2Bucket, body: unknown) {
  const list = Array.isArray(body) ? body : [body];
  const saved: string[] = [];
  const errors: { key: unknown; error: string }[] = [];
  const now = new Date().toISOString();
  for (const raw of list) {
    const e = (raw ?? {}) as Record<string, unknown>;
    const key = typeof e.key === "string" ? e.key : null;
    const poster = typeof e.poster === "string" ? e.poster : null;
    const kind = e.kind === "video" || e.kind === "image" ? e.kind : null;
    const game = str(e.game, 120);
    if (!validKey(key)) errors.push({ key: e.key, error: "Clé invalide" });
    else if (!kind) errors.push({ key, error: "kind doit être image ou video" });
    else if (!game) errors.push({ key, error: "Jeu manquant" });
    else if (poster && !validKey(poster)) errors.push({ key, error: "Miniature invalide" });
    else {
      const object = await bucket.head(key);
      if (!object) {
        errors.push({ key, error: "Fichier absent du stockage : envoie-le d'abord avec PUT /api/media/file" });
        continue;
      }
      await db
        .prepare(
          "INSERT INTO media (key, kind, game, title, taken_at, width, height, duration, size, poster_key, source, added_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, game = excluded.game, " +
            "title = excluded.title, taken_at = excluded.taken_at, width = excluded.width, height = excluded.height, " +
            "duration = excluded.duration, size = excluded.size, poster_key = excluded.poster_key, source = excluded.source",
        )
        .bind(key, kind, game, str(e.title), str(e.takenAt, 40), num(e.width), num(e.height), num(e.duration), object.size, poster, str(e.source, 300), now)
        .run();
      saved.push(key);
    }
  }
  return { saved: saved.length, errors };
}

export async function deleteMedia(db: D1Database, bucket: R2Bucket, key: string) {
  const row = await db.prepare("SELECT poster_key FROM media WHERE key = ?").bind(key).first<{ poster_key: string | null }>();
  await bucket.delete(row?.poster_key ? [key, row.poster_key] : [key]);
  await db.prepare("DELETE FROM media WHERE key = ?").bind(key).run();
  return { deleted: !!row };
}

/** Sert un fichier de R2 avec les en-têtes de cache et la prise en charge de Range. */
export async function serveMedia(request: Request, bucket: R2Bucket, key: string): Promise<Response> {
  const object = await bucket.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return new Response("Introuvable", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "public, max-age=31536000, immutable");
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  const range = object.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (range && request.headers.has("range")) {
    const offset = range.suffix !== undefined ? object.size - range.suffix : (range.offset ?? 0);
    const length = range.suffix !== undefined ? range.suffix : (range.length ?? object.size - offset);
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}
