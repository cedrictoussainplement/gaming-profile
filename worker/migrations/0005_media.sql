-- Galerie : captures d'écran et clips vidéo. Les fichiers sont dans le bucket R2 (binding MEDIA),
-- cette table garde la liste affichée sur /galerie.
-- key : chemin du fichier dans R2 (servi à /media/<key>) ; poster_key : miniature d'une vidéo.
CREATE TABLE media (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  game TEXT NOT NULL,
  title TEXT,
  taken_at TEXT,
  width INTEGER,
  height INTEGER,
  duration REAL,
  size INTEGER,
  poster_key TEXT,
  source TEXT,
  added_at TEXT NOT NULL
);
CREATE INDEX media_taken ON media (taken_at DESC);
