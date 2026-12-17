// Format de GET /api/media, partagé entre le Worker et la page /galerie.

export interface MediaItem {
  key: string;
  /** youtube : vidéo de la chaîne, lue dans une fenêtre YouTube intégrée. */
  kind: "image" | "video" | "youtube";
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
  youtubeId?: string;
  /** Short YouTube (format vertical). */
  short?: boolean;
  views?: number | null;
}

export interface MediaResponse {
  /** false si le stockage R2 n'est pas encore branché au Worker (les vidéos YouTube s'affichent quand même). */
  storage: boolean;
  items: MediaItem[];
}
