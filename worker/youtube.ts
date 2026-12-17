// Vidéos de la chaîne YouTube, lues dans le flux RSS public (aucune clé API).
// Le flux donne les 15 dernières vidéos ; la réponse est gardée 1 h dans le cache du Worker.

import type { MediaItem } from "../src/lib/media";

/** Chaîne YouTube de Cece (@reaskOner). */
export const YOUTUBE_CHANNEL_ID = "UCbIPSw3iko5fygFuaiqHPYg";
const FEED = (id: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`;

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1].trim()) : null;
};

/** Jeux reconnus dans les titres (Medal nomme les vidéos « GrandTheftAutoIV »), en plus de ceux de la galerie. */
const KNOWN_GAMES = ["Grand Theft Auto IV", "Rob Run", "Dirt Town", "Escape from Tarkov", "Delta Force", "Battlefield 6", "Counter-Strike 2"];
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Devine le jeu d'après le titre, parmi les jeux déjà dans la galerie. */
function guessGame(title: string, games: string[]) {
  const t = squash(title);
  return [...games, ...KNOWN_GAMES].find((g) => t.includes(squash(g))) ?? "YouTube";
}

export function parseFeed(xml: string, games: string[]): MediaItem[] {
  const items: MediaItem[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = tag(entry, "yt:videoId");
    if (!id || !/^[\w-]{6,20}$/.test(id)) continue;
    const rawTitle = tag(entry, "title") ?? "";
    const game = guessGame(rawTitle, games);
    // Un titre qui n'est que le nom du jeu (« GrandTheftAutoIV ») n'apporte rien : on affiche le jeu.
    const title = squash(rawTitle) === squash(game) ? null : rawTitle;
    const link = entry.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? "";
    const views = entry.match(/<media:statistics[^>]*views="(\d+)"/)?.[1];
    items.push({
      key: `youtube/${id}`,
      kind: "youtube",
      game,
      title,
      takenAt: tag(entry, "published"),
      width: null,
      height: null,
      duration: null,
      size: null,
      url: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
      poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      youtubeId: id,
      short: link.includes("/shorts/"),
      views: views ? Number(views) : null,
    });
  }
  return items;
}

export async function fetchYoutube(ctx: ExecutionContext, games: string[]): Promise<MediaItem[]> {
  if (!YOUTUBE_CHANNEL_ID) return [];
  const url = FEED(YOUTUBE_CHANNEL_ID);
  const cache = caches.default;
  let res = await cache.match(url);
  if (!res) {
    try {
      const live = await fetch(url, { headers: { "user-agent": "gaming-profile" } });
      if (!live.ok) return [];
      res = new Response(await live.text(), { headers: { "content-type": "application/xml", "cache-control": "public, max-age=3600" } });
      ctx.waitUntil(cache.put(url, res.clone()));
    } catch {
      return [];
    }
  }
  return parseFeed(await res.text(), games);
}
