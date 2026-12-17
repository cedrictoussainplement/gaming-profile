"use client";

// Galerie : lit /api/media (servi par le Worker), fichiers servis depuis R2 à /media/<key>.

import { ChevronLeft, ChevronRight, Film, Image as ImageIcon, Play, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { MediaItem, MediaResponse } from "@/lib/media";

type Kind = "all" | "video" | "image";

const kinds: { id: Kind; label: string }[] = [
  { id: "all", label: "Tout" },
  { id: "video", label: "Clips" },
  { id: "image", label: "Captures" },
];

function formatDuration(s: number) {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function Thumb({ item, onOpen }: { item: MediaItem; onOpen: () => void }) {
  const src = item.kind === "image" ? item.url : item.poster;
  const badge = item.kind === "youtube" ? "YouTube" : item.duration ? formatDuration(item.duration) : "Clip";
  return (
    <button type="button" className="media-thumb" onClick={onOpen} aria-label={item.title ?? item.game}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span className="media-placeholder">{item.game}</span>}
      {item.kind !== "image" && (
        <span className={item.kind === "youtube" ? "media-badge youtube" : "media-badge"}>
          <Play size={12} fill="currentColor" />
          {badge}
        </span>
      )}
      <span className="media-caption">
        <span className="media-game">{item.game}</span>
        {item.takenAt && <span className="media-date">{formatDate(item.takenAt)}</span>}
      </span>
    </button>
  );
}

function Viewer({ items, index, onClose, onMove }: { items: MediaItem[]; index: number; onClose: () => void; onMove: (i: number) => void }) {
  const item = items[index];
  const prev = useCallback(() => onMove((index - 1 + items.length) % items.length), [index, items.length, onMove]);
  const next = useCallback(() => onMove((index + 1) % items.length), [index, items.length, onMove]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, prev, next]);

  return (
    <div className="viewer" role="dialog" aria-modal="true" onClick={onClose}>
      <button type="button" className="viewer-close" onClick={onClose} aria-label="Fermer">
        <X size={22} />
      </button>
      {items.length > 1 && (
        <>
          <button type="button" className="viewer-nav left" onClick={(e) => (e.stopPropagation(), prev())} aria-label="Précédent">
            <ChevronLeft size={28} />
          </button>
          <button type="button" className="viewer-nav right" onClick={(e) => (e.stopPropagation(), next())} aria-label="Suivant">
            <ChevronRight size={28} />
          </button>
        </>
      )}
      <figure className="viewer-body" onClick={(e) => e.stopPropagation()}>
        {item.kind === "youtube" ? (
          <iframe
            key={item.key}
            className={item.short ? "viewer-yt short" : "viewer-yt"}
            src={item.url}
            title={item.title ?? "Vidéo YouTube"}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : item.kind === "video" ? (
          <video key={item.key} src={item.url} poster={item.poster ?? undefined} controls autoPlay playsInline preload="metadata" />
        ) : (
          <img key={item.key} src={item.url} alt={item.title ?? item.game} />
        )}
        <figcaption>
          <strong>{item.title ?? item.game}</strong>
          {item.title && item.game !== "YouTube" && ` · ${item.game}`}
          {item.takenAt && ` · ${formatDate(item.takenAt)}`}
          {item.youtubeId && (
            <>
              {" · "}
              <a href={`https://www.youtube.com/watch?v=${item.youtubeId}`} target="_blank" rel="noopener noreferrer">
                Voir sur YouTube
              </a>
            </>
          )}
        </figcaption>
      </figure>
    </div>
  );
}

export function GalleryView() {
  const [data, setData] = useState<MediaResponse | null | undefined>(undefined);
  const [game, setGame] = useState("all");
  const [kind, setKind] = useState<Kind>("all");
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/media")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MediaResponse | null) => setData(d))
      .catch(() => setData(null));
  }, []);

  const games = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of data?.items ?? []) count.set(m.game, (count.get(m.game) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]);
  }, [data]);

  const shown = useMemo(
    () => (data?.items ?? []).filter((m) => (game === "all" || m.game === game) && (kind === "all" || (kind === "video" ? m.kind !== "image" : m.kind === kind))),
    [data, game, kind],
  );

  if (data === undefined) return <p className="empty">Chargement de la galerie…</p>;
  if (!data || !data.items.length) {
    return <p className="empty">La galerie est vide pour l&apos;instant : les premiers clips arrivent bientôt.</p>;
  }

  const videos = data.items.filter((m) => m.kind !== "image").length;
  const images = data.items.length - videos;

  return (
    <>
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {kinds.map((k) => (
            <button key={k.id} type="button" role="tab" className="tab" aria-selected={kind === k.id} onClick={() => setKind(k.id)}>
              {k.label}
            </button>
          ))}
        </div>
        <select value={game} onChange={(e) => setGame(e.target.value)} aria-label="Jeu">
          <option value="all">Tous les jeux</option>
          {games.map(([g, n]) => (
            <option key={g} value={g}>
              {g} ({n})
            </option>
          ))}
        </select>
        <span className="media-count">
          <Film size={14} /> {videos} clips · <ImageIcon size={14} /> {images} captures
        </span>
      </div>
      {shown.length ? (
        <div className="media-grid">
          {shown.map((m, i) => (
            <Thumb key={m.key} item={m} onOpen={() => setOpen(i)} />
          ))}
        </div>
      ) : (
        <p className="empty">Rien pour ce filtre.</p>
      )}
      {open !== null && shown[open] && <Viewer items={shown} index={open} onClose={() => setOpen(null)} onMove={setOpen} />}
    </>
  );
}
