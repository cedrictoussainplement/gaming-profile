// Format de GET /api/media, partagé entre le Worker et la page /galerie.

export interface MediaItem {
  key: string;
  kind: "image" | "video";
  game: string;
  title: string | null;
  takenAt: string | null;
  width: number | null;
  height: number | null;
  /** Durée en secondes (vidéos). */
  duration: number | null;
  size: number | null;
  /** URL du fichier, /media/<key>. */
  url: string;
  /** Miniature d'une vidéo, /media/<poster_key>. */
  poster: string | null;
}

export interface MediaResponse {
  /** false si le stockage R2 n'est pas encore branché au Worker. */
  storage: boolean;
  items: MediaItem[];
}
