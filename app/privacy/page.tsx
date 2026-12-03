import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/content/site";

// DRAFT for Dotan's approval (Dec 3, 2026). Not legal advice. Before main:
// fill every [to confirm] / [לאישור], drop the draft notice and `robots`, and
// add /privacy to the sitemap.
export const metadata: Metadata = {
  title: "Privacy",
  description: "How Dotan Veretzky's website and games handle analytics cookies, the contact form and game saves.",
  alternates: { canonical: `${site.url}/privacy` },
  robots: { index: false, follow: true },
};

const UPDATED = "3 December 2026 (draft)";
const SITES = [
  "dotanv.vercel.app",
  "beat-em-pie.vercel.app",
  "count-dawn.vercel.app",
  "orbital-breach.vercel.app",
  "dotkemon.vercel.app",
];

type Section = { title: string; body: React.ReactNode[] };

const email = <a href={`mailto:${site.email}`}>{site.email}</a>;

const en: Section[] = [
  {
    title: "Who is responsible",
    body: [
      <>These sites are run privately by Dotan Veretzky, Israel (the controller). Questions or data requests: {email}.</>,
      <>This policy covers {SITES.join(", ")}. When a game is played inside itch.io or another portal, that portal&apos;s own policy also applies.</>,
    ],
  },
  {
    title: "Google Analytics 4 (only if you accept)",
    body: [
      <>What: pages and screens viewed, simple game events (for example &quot;started a game&quot;), device and browser type, referring site and approximate location (country / city) derived by Google from your IP address. Google Analytics 4 does not store full IP addresses. Google signals and ad personalisation are off, and there are no ads.</>,
      <>When: nothing from Google is loaded until you press Accept in the cookie bar. Without a choice, or after Decline, Google Analytics is not loaded and no Google cookies are set (Google Consent Mode v2, everything denied by default).</>,
      <>Cookies: <code>_ga</code> and <code>_ga_&lt;ID&gt;</code>, set by Google on this site&apos;s domain, kept up to 2 years. Analytics data retention in Google Analytics: [to confirm: 2 or 14 months].</>,
      <>Recipient: Google (Google Ireland / Google LLC, may be processed in the US). Legal basis for EU/UK visitors: your consent, which you can withdraw at any time.</>,
      <>Opt out: use &quot;Cookie settings&quot; in the footer or game menu, delete cookies in your browser, or install Google&apos;s opt-out add-on (tools.google.com/dlpage/gaoptout).</>,
    ],
  },
  {
    title: "Hosting and cookieless statistics",
    body: [
      <>The sites are hosted on Vercel. Like any web server, Vercel processes your IP address and request details to deliver pages and protect against abuse; logs are kept for a short period under Vercel&apos;s terms [to confirm].</>,
      <>Vercel Web Analytics / Speed Insights count visits and page speed without cookies; query strings and fragments are removed before sending.</>,
    ],
  },
  {
    title: "Contact form (Formspree, personal site)",
    body: [
      <>If you write to me, the form sends your name, email and message to Formspree (US), which forwards it to me. You don&apos;t have to fill it in; without it I simply can&apos;t answer you. I use it only to reply, and delete it on request or when it is no longer needed [to confirm: retention period].</>,
    ],
  },
  {
    title: "Social-proof widget (ProveSource, personal site)",
    body: [
      <>The personal site shows small activity notifications from ProveSource, which may process your IP address and store an identifier in your browser [to confirm with Dotan: keep, or load it only after consent].</>,
    ],
  },
  {
    title: "Game saves and settings (your device only)",
    body: [
      <>Games keep scores, settings and progress in your browser&apos;s local storage. This stays on your device and is not sent to me. Your cookie choice is stored the same way (<code>dv-consent</code>). Clear site data in your browser to remove it.</>,
      <>Online play (Orbital Breach, Dotkémon) connects your browser to a game server or directly to other players (peer to peer). The server sees your IP address and the name you type for the match; it is used only to run the match [to confirm: no long-term storage].</>,
    ],
  },
  {
    title: "Planned: leaderboards",
    body: [
      <>Planned, not active yet: public leaderboards with a nickname and score. This policy will be updated before they launch.</>,
    ],
  },
  {
    title: "Your rights",
    body: [
      <>Under the Israeli Privacy Protection Law, 5741-1981 (including Amendment 13, in force since August 2025), you can ask to see the information about you and to correct or delete it. If you are in the EU or UK, the GDPR also gives you rights of access, rectification, erasure, restriction, objection and portability, the right to withdraw consent, and the right to complain to your data protection authority. In Israel you can contact the Privacy Protection Authority.</>,
      <>Send requests to {email}. I may ask for details to confirm it&apos;s you.</>,
    ],
  },
  {
    title: "Changes",
    body: [<>Last updated: {UPDATED}. Changes will be published on this page.</>],
  },
];

const he: Section[] = [
  {
    title: "מי אחראי",
    body: [
      <>האתרים מופעלים באופן פרטי על ידי דותן ורצקי, ישראל (בעל השליטה במידע). שאלות ובקשות בנושא מידע: {email}.</>,
      <>המדיניות חלה על {SITES.join(", ")}. כשמשחקים דרך itch.io או פורטל אחר, חלה גם המדיניות של אותו פורטל.</>,
    ],
  },
  {
    title: "Google Analytics 4 (רק אם מאשרים)",
    body: [
      <>מה נאסף: דפים ומסכים שנצפו, אירועי משחק פשוטים (למשל &quot;התחיל משחק&quot;), סוג מכשיר ודפדפן, האתר שממנו הגעתם ומיקום משוער (מדינה / עיר) ש-Google גוזרת מכתובת ה-IP. Google Analytics 4 לא שומר כתובות IP מלאות. Google signals והתאמת פרסומות כבויים, ואין פרסומות.</>,
      <>מתי: שום דבר של Google לא נטען עד שלוחצים &quot;אישור&quot; בפס העוגיות. בלי בחירה, או אחרי &quot;דחייה&quot;, Google Analytics לא נטען ולא נשמרות עוגיות של Google (Google Consent Mode v2, הכול חסום כברירת מחדל).</>,
      <>עוגיות: <code>_ga</code> ו-<code>_ga_&lt;ID&gt;</code>, נשמרות עד שנתיים. תקופת שמירת הנתונים ב-Google Analytics: [לאישור: 2 או 14 חודשים].</>,
      <>מקבל המידע: Google (ייתכן עיבוד בארה&quot;ב). לגולשים מהאיחוד האירופי ובריטניה הבסיס הוא הסכמה, שאפשר לבטל בכל רגע.</>,
      <>ביטול: &quot;הגדרות עוגיות&quot; בתחתית האתר או בתפריט המשחק, מחיקת עוגיות בדפדפן, או התוסף של Google לחסימת Analytics.</>,
    ],
  },
  {
    title: "אחסון וסטטיסטיקה בלי עוגיות",
    body: [
      <>האתרים מאוחסנים ב-Vercel. כמו כל שרת, Vercel מעבדת את כתובת ה-IP ופרטי הבקשה כדי להציג את הדפים ולהגן מפני ניצול לרעה; הלוגים נשמרים לזמן קצר לפי תנאי Vercel [לאישור].</>,
      <>Vercel Web Analytics ו-Speed Insights סופרים ביקורים ומהירות בלי עוגיות, ופרמטרים בכתובת מוסרים לפני השליחה.</>,
    ],
  },
  {
    title: "טופס יצירת קשר (Formspree, באתר האישי)",
    body: [
      <>אם כותבים לי, הטופס שולח שם, אימייל והודעה ל-Formspree (ארה&quot;ב), שמעבירה אליי. אין חובה למלא אותו; בלי הפרטים פשוט לא אוכל לענות. המידע משמש רק למענה, ונמחק לפי בקשה או כשאין בו עוד צורך [לאישור: תקופת שמירה].</>,
    ],
  },
  {
    title: "וידג'ט ProveSource (באתר האישי)",
    body: [
      <>האתר האישי מציג התראות פעילות קטנות של ProveSource, שעשויה לעבד כתובת IP ולשמור מזהה בדפדפן [לאישור דותן: להשאיר, או לטעון רק אחרי הסכמה].</>,
    ],
  },
  {
    title: "שמירות משחק והגדרות (רק במכשיר שלכם)",
    body: [
      <>המשחקים שומרים ניקוד, הגדרות והתקדמות ב-local storage של הדפדפן. זה נשאר במכשיר ולא נשלח אליי. גם הבחירה בעניין העוגיות נשמרת כך (<code>dv-consent</code>). מחיקת נתוני האתר בדפדפן מסירה אותם.</>,
      <>משחק אונליין (Orbital Breach, Dotkémon) מחבר את הדפדפן לשרת משחק או ישירות לשחקנים אחרים. השרת רואה את כתובת ה-IP ואת השם שהקלדתם למשחק, רק לצורך ניהול המשחק [לאישור: בלי שמירה לטווח ארוך].</>,
    ],
  },
  {
    title: "מתוכנן: טבלאות שיאים",
    body: [<>מתוכנן, עוד לא פעיל: טבלאות שיאים ציבוריות עם כינוי וניקוד. המדיניות תעודכן לפני ההשקה.</>],
  },
  {
    title: "הזכויות שלכם",
    body: [
      <>לפי חוק הגנת הפרטיות, התשמ&quot;א-1981 (כולל תיקון 13, בתוקף מאוגוסט 2025), אפשר לבקש לעיין במידע עליכם ולבקש לתקן או למחוק אותו. גולשים מהאיחוד האירופי ובריטניה זכאים גם לזכויות לפי GDPR: עיון, תיקון, מחיקה, הגבלה, התנגדות, ניוד, ביטול הסכמה ותלונה לרשות להגנת מידע. בישראל אפשר לפנות לרשות להגנת הפרטיות.</>,
      <>בקשות: {email}. ייתכן שאבקש פרטים כדי לוודא שמדובר בכם.</>,
    ],
  },
  {
    title: "שינויים",
    body: [<>עודכן לאחרונה: 3 בדצמבר 2026 (טיוטה). שינויים יפורסמו בדף הזה.</>],
  },
];

function Sections({ items }: { items: Section[] }) {
  return (
    <>
      {items.map((s) => (
        <section key={s.title} className="mt-8">
          <h3 className="font-display text-xl font-medium">{s.title}</h3>
          {s.body.map((p, i) => (
            <p key={i} className="mt-3 leading-relaxed text-ink/80">
              {p}
            </p>
          ))}
        </section>
      ))}
    </>
  );
}

export default function PrivacyPage() {
  return (
    <main className="min-h-[100svh] bg-canvas px-6 py-16 text-ink [&_a]:underline [&_a]:underline-offset-4">
      <div className="mx-auto max-w-2xl">
        <p
          role="note"
          className="rounded-lg border border-line bg-canvas-inset px-4 py-3 text-sm text-ink/80"
        >
          DRAFT for review, not yet approved. טיוטה לבדיקה, עדיין לא מאושרת.
        </p>
        <Link href="/" className="mt-8 inline-block text-sm text-ink/60">
          ← {site.fullName}
        </Link>
        <h1 className="mt-4 font-display text-4xl font-semibold">Privacy · פרטיות</h1>
        <p className="mt-3 text-sm text-ink/60">
          <a href="#en">English</a> · <a href="#he">עברית</a> ·{" "}
          <button type="button" data-dv-consent-open className="underline underline-offset-4">
            Cookie settings · הגדרות עוגיות
          </button>
        </p>

        <article id="en" lang="en" dir="ltr" className="mt-10">
          <h2 className="font-display text-2xl font-semibold">Privacy policy</h2>
          <Sections items={en} />
        </article>

        <article id="he" lang="he" dir="rtl" className="mt-16 border-t border-line pt-10 text-right">
          <h2 className="font-display text-2xl font-semibold">מדיניות פרטיות</h2>
          <Sections items={he} />
        </article>
      </div>
    </main>
  );
}
