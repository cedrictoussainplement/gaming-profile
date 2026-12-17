import type { Metadata } from "next";
import { Sidebar } from "../sidebar";
import { GalleryView } from "./gallery";

export const metadata: Metadata = {
  title: "reask · Galerie",
  description: "Les captures d'écran et les clips de reask, jeu par jeu.",
};

export default function GalleryPage() {
  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <header className="page-head">
          <h1>Galerie</h1>
          <p>Captures d&apos;écran et clips, jeu par jeu.</p>
        </header>
        <GalleryView />
      </main>
    </div>
  );
}
