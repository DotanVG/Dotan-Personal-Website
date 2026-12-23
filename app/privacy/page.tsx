import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/content/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How Dotan Veretzky's website and games handle analytics cookies, the contact form and game saves.",
  alternates: { canonical: `${site.url}/privacy` },
  robots: { index: false, follow: true },
};

const UPDATED = "5 December 2026";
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
    title: "Games on other sites",
    body: [
      <>The games are also published on itch.io and similar portals. Those sites have their own privacy policies and may collect data themselves. That collection is outside my control. The cookie choice on my sites covers only Google Analytics on my own sites.</>,
      <>An itch.io page may embed a game in an iframe, or it may link to the game on my site. Inside an iframe, the game shows no cookie prompt and does not load Google Analytics.</>,
      <>When Count Dawn or BeatEmPie opens inside the Man Cave arcade, the game starts without an analytics prompt because the embedded game does not load optional analytics (Google Analytics, Vercel Web Analytics or Speed Insights). It does not change any existing cookie choice. Game settings may be stored in your browser, and normal game-server requests, including leaderboard features, can still occur. The surrounding site and standalone games keep their own privacy settings.</>,
    ],
  },
  {
    title: "Google Analytics 4 (only if you accept)",
    body: [
      <>What: pages and screens viewed, simple game events (for example &quot;started a game&quot;), device and browser type, referring site and approximate location (country / city) derived by Google from your IP address. Google Analytics 4 does not store full IP addresses. Google signals and ad personalisation are off, and there are no ads.</>,
      <>When: nothing from Google is loaded until you press Accept. Without a choice, or after No thanks (the same as closing the prompt), Google Analytics is not loaded and no Google cookies are set (Google Consent Mode v2, everything denied by default).</>,
      <>Cookies: <code>_ga</code> and <code>_ga_&lt;ID&gt;</code>, set by Google on this site&apos;s domain, kept up to 2 years. Analytics data retention in Google Analytics: 14 months.</>,
      <>Recipient: Google (Google Ireland / Google LLC, may be processed in the US). Legal basis for EU/UK visitors: your consent, which you can withdraw at any time.</>,
      <>Opt out: use &quot;Privacy settings&quot; in the footer or game menu, delete cookies in your browser, or install Google&apos;s opt-out add-on (tools.google.com/dlpage/gaoptout).</>,
    ],
  },
  {
    title: "Hosting and cookieless statistics",
    body: [
      <>The websites are hosted on Vercel. The Orbital Breach game server runs on Render, with Cloudflare in front of that server. Like any web server, Vercel processes your IP address and request details to deliver pages and protect against abuse; runtime logs are kept for no more than one day under Vercel&apos;s documented log retention for the Hobby and Pro plans (build logs are kept with the deployment).</>,
      <>Vercel Web Analytics / Speed Insights count visits and page speed without cookies; query strings and fragments are removed before sending.</>,
    ],
  },
  {
    title: "Contact form (Formspree, personal site)",
    body: [
      <>Contact-form messages are delivered by email via Formspree and kept by the site owner at his discretion for as long as needed to reply and follow up.</>,
    ],
  },
  {
    title: "Social-proof widget (ProveSource, personal site)",
    body: [
      <>The personal site shows small activity notifications from ProveSource only after you accept. ProveSource may process your IP address and store an identifier in your browser.</>,
    ],
  },
  {
    title: "Game saves and settings (your device only)",
    body: [
      <>Games keep scores, settings and progress in your browser&apos;s local storage. This stays on your device and is not sent to me. Your cookie choice is stored the same way (<code>dv-consent</code>). Clear site data in your browser to remove it.</>,
      <>Online play (Orbital Breach, Dotkémon) connects your browser to a game server or directly to other players (peer to peer). The server sees your IP address and the name you type for the match; it is used only to run the match. Dotkémon: names and room state exist only in the game server&apos;s memory while the room is open and disappear when it closes; your IP address is held in memory for about a minute for rate limiting; there is no database or file storage, and the server&apos;s operational log may contain the network address headers of one request per server restart plus aggregate usage counters, never names.</>,
      <>Orbital Breach: the match runs through a game server over a WebSocket, not a direct link between players. The name you type, the room and the match stay in the server&apos;s memory while the room is open and are removed when you leave; an empty room closes. If the connection drops, the server keeps your name for 20 seconds so you can rejoin. People in the room see that name. The public room list shows the room&apos;s name, how many people are in it, and whether you can join. Your IP address is held in memory for about a minute to limit join attempts. There is no database. The server&apos;s log records that it started, and the error if startup fails. It does not record player names.</>,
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
    title: "משחקים באתרים אחרים",
    body: [
      <>המשחקים מתפרסמים גם ב-itch.io ובפורטלים דומים. לאתרים האלה יש מדיניות פרטיות משלהם, והם עשויים לאסוף מידע בעצמם. האיסוף הזה לא בשליטתי. בחירת העוגיות באתרים שלי מכסה רק את Google Analytics באתרים שלי.</>,
      <>עמוד ב-itch.io יכול להטמיע משחק בתוך iframe, או לקשר לאתר המשחק. בתוך iframe לא מוצגת בקשת העוגיות, ו-Google Analytics לא נטען.</>,
      <>כשפותחים את Count Dawn או את BeatEmPie במכונת הארקייד ב־Man Cave, המשחק מתחיל בלי חלון מדידה כי ההטמעה לא טוענת מדידה אופציונלית (Google Analytics, ‏Vercel Web Analytics או Speed Insights). בחירת העוגיות הקיימת לא משתנה. הגדרות המשחק עשויות להישמר בדפדפן, ובקשות רגילות לשרת המשחק, כולל עבור לוח התוצאות, עדיין עשויות להישלח. הגדרות הפרטיות של האתר ושל גרסאות המשחק העצמאיות נשארות נפרדות.</>,
    ],
  },
  {
    title: "Google Analytics 4 (רק אם מאשרים)",
    body: [
      <>מה נאסף: דפים ומסכים שנצפו, אירועי משחק פשוטים (למשל &quot;התחיל משחק&quot;), סוג מכשיר ודפדפן, האתר שממנו הגעתם ומיקום משוער (מדינה / עיר) ש-Google גוזרת מכתובת ה-IP. Google Analytics 4 לא שומר כתובות IP מלאות. Google signals והתאמת פרסומות כבויים, ואין פרסומות.</>,
      <>מתי: שום דבר של Google לא נטען עד שלוחצים &quot;אישור&quot;. בלי בחירה, או אחרי &quot;לא תודה&quot; (כמו סגירת החלון), Google Analytics לא נטען ולא נשמרות עוגיות של Google (Google Consent Mode v2, הכול חסום כברירת מחדל).</>,
      <>עוגיות: <code>_ga</code> ו-<code>_ga_&lt;ID&gt;</code>, נשמרות עד שנתיים. תקופת שמירת הנתונים ב-Google Analytics: 14 חודשים.</>,
      <>מקבל המידע: Google (ייתכן עיבוד בארה&quot;ב). לגולשים מהאיחוד האירופי ובריטניה הבסיס הוא הסכמה, שאפשר לבטל בכל רגע.</>,
      <>ביטול: &quot;הגדרות פרטיות&quot; בתחתית האתר או בתפריט המשחק, מחיקת עוגיות בדפדפן, או התוסף של Google לחסימת Analytics.</>,
    ],
  },
  {
    title: "אחסון וסטטיסטיקה בלי עוגיות",
    body: [
      <>האתרים מאוחסנים ב-Vercel. שרת המשחק של Orbital Breach רץ על Render, ו-Cloudflare עומד לפניו. כמו כל שרת, Vercel מעבדת את כתובת ה-IP ופרטי הבקשה כדי להציג את הדפים ולהגן מפני ניצול לרעה; הלוגים נשמרים לזמן קצר לפי תיעוד שמירת הלוגים של Vercel: לוגי ריצה נשמרים עד יום אחד לכל היותר בתוכניות Hobby ו-Pro (לוגי בנייה נשמרים עם הפריסה).</>,
      <>Vercel Web Analytics ו-Speed Insights סופרים ביקורים ומהירות בלי עוגיות, ופרמטרים בכתובת מוסרים לפני השליחה.</>,
    ],
  },
  {
    title: "טופס יצירת קשר (Formspree, באתר האישי)",
    body: [
      <>הודעות מטופס יצירת הקשר נשלחות באימייל דרך Formspree, ובעל האתר שומר אותן לפי שיקול דעתו כל עוד צריך כדי לענות ולהמשיך לטפל בפנייה.</>,
    ],
  },
  {
    title: "וידג'ט ProveSource (באתר האישי)",
    body: [
      <>האתר האישי מציג התראות פעילות קטנות של ProveSource רק אחרי שמאשרים. ProveSource עשויה לעבד כתובת IP ולשמור מזהה בדפדפן.</>,
    ],
  },
  {
    title: "שמירות משחק והגדרות (רק במכשיר שלכם)",
    body: [
      <>המשחקים שומרים ניקוד, הגדרות והתקדמות ב-local storage של הדפדפן. זה נשאר במכשיר ולא נשלח אליי. גם הבחירה בעניין העוגיות נשמרת כך (<code>dv-consent</code>). מחיקת נתוני האתר בדפדפן מסירה אותם.</>,
      <>משחק אונליין (Orbital Breach, Dotkémon) מחבר את הדפדפן לשרת משחק או ישירות לשחקנים אחרים. השרת רואה את כתובת ה-IP ואת השם שהקלדתם למשחק, רק לצורך ניהול המשחק. ב-Dotkémon: השמות ומצב החדר נשמרים רק בזיכרון של שרת המשחק כל עוד החדר פתוח ונמחקים עם סגירתו; כתובת ה-IP נשמרת בזיכרון כדקה לצורך הגבלת קצב; אין מסד נתונים או אחסון קבצים, ולוג התפעול של השרת עשוי לכלול את כותרות כתובת הרשת של בקשה אחת בכל הפעלה מחדש של השרת וספירות שימוש מצטברות, אף פעם לא שמות.</>,
      <>Orbital Breach: המשחק רץ דרך שרת משחק ב-WebSocket, לא בחיבור ישיר בין שחקנים. השם שהקלדתם, החדר ומצב המשחק נשמרים בזיכרון של השרת כל עוד החדר פתוח, ונמחקים כשעוזבים; חדר ריק נסגר. אם החיבור נופל, השרת שומר את השם 20 שניות כדי שאפשר לחזור. מי שנמצא בחדר רואה את השם. רשימת החדרים הציבורית מציגה את שם החדר, כמה אנשים בו, ואם אפשר להצטרף. כתובת ה-IP נשמרת בזיכרון כדקה כדי להגביל ניסיונות הצטרפות. אין מסד נתונים. הלוג של השרת רושם שהשרת עלה, ואת השגיאה אם העלייה נכשלה. הוא לא רושם שמות של שחקנים.</>,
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
    body: [<>עודכן לאחרונה: 5 בדצמבר 2026. שינויים יפורסמו בדף הזה.</>],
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
        <Link href="/" className="mt-8 inline-block text-sm text-ink/60">
          ← {site.fullName}
        </Link>
        <h1 className="mt-4 font-display text-4xl font-semibold">Privacy · פרטיות</h1>
        <p className="mt-3 text-sm text-ink/60">
          <a href="#en">English</a> · <a href="#he">עברית</a> ·{" "}
          <button type="button" data-dv-consent-open className="underline underline-offset-4">
            Privacy settings · הגדרות פרטיות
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
