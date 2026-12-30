import type { MetadataRoute } from "next";
import { roomGuide } from "@/content/room-guide";
import { lastContentChange, site } from "@/content/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: site.url,
      lastModified: lastContentChange,
    },
    { url: new URL(roomGuide.path, site.url).href, lastModified: lastContentChange },
  ];
}
