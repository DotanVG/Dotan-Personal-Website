import { lastContentChange, profileJsonLd } from "@/content/site";
import Portfolio from "./Portfolio";

export const metadata = { other: { date: lastContentChange } };

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(profileJsonLd).replace(/</g, "\\u003c") }}
      />
      <Portfolio />
    </>
  );
}
