import type { SiteConfig } from "@/types";
import { aiProjects } from "./ai-projects";
import { education } from "./education";
import { experience } from "./experience";
import { selectedProjects } from "./selected-projects";

// Update only for editorial changes to each page (3f6ea2a and 8eca044).
export const lastContentChange = "2026-12-28";
export const guideLastModified = "2026-12-31";

export const site: SiteConfig = {
  name: "Dotan",
  fullName: "Dotan Veretzky",
  roles: [
    "Software Engineer",
    "AI Builder",
    "Indie Game Developer",
    "Electronics Practical Engineer",
    "Always building, always learning.",
  ],
  tagline: "Software Engineer, AI Builder & Indie Game Developer",
  bio: [
    "I'm Dotan Veretzky, a full-stack software engineer, AI builder and indie game developer based in Israel. I build browser games with Phaser, Three.js and TypeScript, including Count Dawn, BeatEmPie and Orbital Breach, and AI tooling with Claude Code, Codex and the OpenAI API.",
    "On the AI side I build practical agent tooling: DocuMind AI, a document-analysis app on OpenAI models, the Video Director skill, a Claude Code skill that directs and edits videos, and a multi-agent workflow where Codex and Claude Code agents ship my side projects through pull requests, QA gates and staged releases.",
    "I am passionate about software. A full-stack developer with a deep grounding in computers and electronics, plus rich experience across low-voltage systems, networks, communications and tutoring.",
    "I am a quick learner and a team player who gets things done. I adapt easily to new environments and challenges and care about building software that feels effortless to use.",
  ],
  location: "Israel",
  email: "dotanvg@gmail.com",
  phone: "+972-54-779-2350",
  phoneIntl: "+972547792350",
  whatsappE164: "972547792350",
  dob: "1994-09-08",
  social: {
    linkedin: "https://www.linkedin.com/in/dotan-v/",
    github: "https://github.com/DotanVG",
    itch: "https://dotanv.itch.io/",
    whatsapp: "https://api.whatsapp.com/send?phone=972547792350",
  },
  services: {
    formspreeId: "xqknykyd",
    proveSourceApiKey:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhY2NvdW50SWQiOiI2MmNhZDNlMWMyOGRjYjYzZDY0ZDEyYjMiLCJpYXQiOjE2NTc0NTk2ODF9.ANrAwRNxOGnHpka90mJ7jybFpTVFgv248OOxUoZDpYA", // gitleaks:allow (public client-side ProveSource key, already shipped in the browser bundle)
    proveSourceVersion: "0.0.4",
    gaId: "G-EFHW18YHGH",
  },
  url: "https://dotanv.vercel.app",
};

export const profileJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": `${site.url}/#person`,
      name: site.fullName,
      givenName: "Dotan",
      familyName: "Veretzky",
      alternateName: ["Dotan V", "DotanVG"],
      email: `mailto:${site.email}`,
      telephone: site.phone,
      url: site.url,
      image: `${site.url}/images/avatar.jpg`,
      jobTitle: experience.filter((e) => e.current).map((e) => e.role),
      hasOccupation: ["AI Builder", "Software Engineer"].map((name) => ({ "@type": "Occupation", name })),
      description:
        "Software engineer, AI builder and indie game developer in Israel. Builds browser games (Phaser, Three.js), full-stack TypeScript apps and AI agent tooling.",
      address: { "@type": "PostalAddress", addressCountry: "IL" },
      knowsAbout: [
        "AI agents",
        "Multi-agent workflows",
        "LLM applications",
        "Claude Code",
        "Codex",
        "OpenAI API",
        "TypeScript",
        "Next.js",
        "React",
        "Node.js",
        "Phaser",
        "Three.js",
        "Browser games",
        "Game development",
        "QA and integration testing",
      ],
      sameAs: [site.social.linkedin, site.social.github, site.social.itch],
      worksFor: experience
        .filter((e) => e.current)
        .map((e) => ({ "@type": "Organization", name: e.company, ...(e.companyUrl && { url: e.companyUrl }) })),
      alumniOf: education.map((e) => ({ "@type": "EducationalOrganization", name: e.school })),
    },
    {
      "@type": "ProfilePage",
      url: site.url,
      mainEntity: { "@id": `${site.url}/#person` },
      dateModified: lastContentChange,
    },
    {
      "@type": "WebSite",
      "@id": `${site.url}/#website`,
      url: site.url,
      name: site.fullName,
      inLanguage: "en",
      author: { "@id": `${site.url}/#person` },
    },
    // The portfolio's own featured work, credited to the person so engines can connect them.
    ...selectedProjects.map((p) => ({
      "@type": p.schemaType,
      name: p.title,
      description: p.description,
      url: p.url,
      sameAs: [p.sourceUrl],
      author: { "@id": `${site.url}/#person` },
      ...(p.schemaType === "VideoGame" && { gamePlatform: "Web browser", isAccessibleForFree: true }),
      ...(p.schemaType === "WebApplication" && { applicationCategory: "DeveloperApplication", operatingSystem: "Web browser" }),
    })),
    ...aiProjects.map((p) => ({
      "@type": p.schemaType,
      "@id": `${site.url}/#${p.slug}`,
      name: p.title,
      description: p.description,
      url: p.url,
      author: { "@id": `${site.url}/#person` },
      ...(p.schemaType === "SoftwareSourceCode" && {
        codeRepository: p.sourceUrl,
        programmingLanguage: p.language,
        license: p.license,
      }),
      ...(p.schemaType === "TechArticle" && { datePublished: p.publishedOn, headline: p.title }),
    })),
  ],
};
