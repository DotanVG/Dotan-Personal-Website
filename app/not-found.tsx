import Link from "next/link";

export const metadata = { title: "404 · Wrong door" };

export default function NotFound() {
  return (
    <main id="wrong-door" className="flex min-h-[100svh] flex-col items-center justify-center bg-[#0c0b18] px-5 py-10 text-center text-white">
      <style>{`html:has(#wrong-door) { scrollbar-gutter: auto; background: #0c0b18; }`}</style>
      <svg aria-hidden="true" viewBox="0 0 128 96" className="w-full max-w-md" shapeRendering="crispEdges">
        <defs>
          <radialGradient id="door-light">
            <stop stopColor="#6437be" />
            <stop offset="1" stopColor="#6437be" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="64" cy="52" rx="64" ry="44" fill="url(#door-light)" />
        <path fill="#34265a" d="M12 81h104v2H12zM21 86h25v1H21zM88 87h16v1H88zM24 45h10v4H24zM30 39h7v4h-7zM93 55h12v4H93zM91 61h8v4h-8z" />
        <path fill="#bc9aff" d="M24 23h2v3h3v2h-3v3h-2v-3h-3v-2h3zM102 32h2v3h3v2h-3v3h-2v-3h-3v-2h3zM94 17h2v2h-2zM15 52h2v2h-2z" />
        {/* Stepped arcade frame and recessed door */}
        <path fill="#130f28" stroke="#9062ed" strokeWidth="2" d="M39 80V19h4v-4h42v4h4v61z" />
        <path fill="#51358c" d="M42 79V21h4v-3h36v3h4v58z" />
        <path fill="#261946" stroke="#150e2c" strokeWidth="2" d="M46 79V24h36v55z" />
        <path fill="#402970" d="M49 48h30v10H49zM49 62h30v13H49z" />
        <path fill="#100d23" d="M48 27h32v17H48zM53 50h22v6H53z" />
        {/* Pixel digits and a pair of eyes behind the mail slot */}
        <path fill="#ffda48" d="M51 31h2v4h3v-4h2v9h-2v-3h-5zM70 31h2v4h3v-4h2v9h-2v-3h-5z" />
        <path fill="none" stroke="#ffda48" strokeWidth="2" d="M61 32h6v7h-6z" />
        <path fill="#fff6bc" d="M59 51h3v4h-3zM66 51h3v4h-3z" />
        <path fill="#ffb633" d="M76 58h5v5h-5z" />
        <path fill="#fff6bc" d="M76 58h4v2h-4zM46 78h36v2H46z" />
        <path fill="#ffc842" d="M42 80h44v2H42z" />
        <path fill="#ffb633" opacity=".25" d="M46 82h36l12 10H34z" />
        {/* Potted cactus */}
        <path fill="#42bfaa" d="M28 74V62h2v-2h3v10h3v-5h3v7h-6v2zM23 64h3v3h2v3h-5z" />
        <path fill="#ff9277" d="M24 74h13v3h-2v5h-9v-5h-2z" />
        <path fill="#be506e" d="M26 77h9v2h-9zM32 79h3v3h-3z" />
      </svg>
      <h1 className="mt-4 font-display text-5xl font-bold tracking-tight sm:text-7xl">
        <span className="sr-only">404 · </span>Wrong door<span className="text-accent-glow">.</span>
      </h1>
      <p className="mt-4 text-[#c6bfdc] sm:text-lg">There’s no page behind this one.</p>
      <Link
        href="/"
        prefetch={false}
        className="mt-8 inline-flex min-h-12 items-center gap-3 rounded-xl bg-accent-glow px-6 font-bold text-black shadow-[0_4px_0_#a86608] hover:bg-yellow-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-white"
      >
        <span aria-hidden="true">←</span> Back home
      </Link>
    </main>
  );
}
