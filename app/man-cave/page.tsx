import type { Metadata } from "next";
import Link from "next/link";
import { roomGuide } from "@/content/room-guide";
import { site } from "@/content/site";

export const metadata: Metadata = {
  title: roomGuide.title,
  description: roomGuide.description,
  alternates: { canonical: new URL(roomGuide.path, site.url) },
  openGraph: { title: roomGuide.title, description: roomGuide.description, url: new URL(roomGuide.path, site.url) },
};

export default function ManCaveGuidePage() {
  return (
    <main className="mx-auto max-w-3xl space-y-10 px-6 py-12">
      <header className="space-y-4">
        <h1 className="text-4xl font-bold">{roomGuide.title}</h1>
        <p>{roomGuide.description}</p>
        <nav aria-label="Portfolio views" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link className="underline" href={roomGuide.experiencePath}>Open Explore mode</Link>
          <Link className="underline" href="/">Read the Clean portfolio</Link>
        </nav>
        <p>This guide works without JavaScript. The interactive room needs JavaScript and WebGL.</p>
      </header>
      <section aria-labelledby="stations-title" className="space-y-3">
        <h2 id="stations-title" className="text-2xl font-semibold">Stations</h2>
        <dl className="space-y-4">
          {roomGuide.stations.map(({ name, description }) => (
            <div key={name}>
              <dt className="font-semibold">{name}</dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="controls-title" className="space-y-3">
        <h2 id="controls-title" className="text-2xl font-semibold">Room controls</h2>
        <dl className="space-y-4">
          {roomGuide.controls.map(({ name, text }) => (
            <div key={name}>
              <dt className="font-semibold">{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>Choose Clean in the site header to leave Explore, or use the portfolio link above.</p>
      </section>
      <section aria-labelledby="hints-title" className="space-y-3">
        <h2 id="hints-title" className="text-2xl font-semibold">Spoiler-light hints</h2>
        <ul className="list-disc space-y-2 pl-5">
          {roomGuide.hints.map((hint) => <li key={hint}>{hint}</li>)}
        </ul>
      </section>
    </main>
  );
}
