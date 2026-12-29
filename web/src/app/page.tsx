import Link from "next/link";
import { redirect } from "next/navigation";
import { firstPage, getActor } from "@/lib/access";
import { APP_NAME, APP_TAGLINE, AREA_LEARN, AREA_MANAGE, AREA_TEACH, PRODUCT_CREDIT } from "@/lib/brand";
import { Wordmark } from "@/components/Wordmark";

export const instant = false;

const CARDS = [
  {
    area: AREA_MANAGE,
    name: "Manage",
    line: "For administrators and managers",
    className: "area-card area-manage",
    drawing: "laptop",
  },
  {
    area: AREA_TEACH,
    name: "Teach",
    line: "For teachers and instructors",
    className: "area-card area-teach",
    drawing: "checklist",
  },
  {
    area: AREA_LEARN,
    name: "Learn",
    line: "For students and learners",
    className: "area-card area-learn",
    drawing: "books",
  },
] as const;

export default async function HomePage() {
  const actor = await getActor();
  if (actor) {
    const next = firstPage(actor);
    redirect(next === "/login" ? "/login" : next);
  }

  return (
    <div className="front-page">
      <span className="front-shape front-shape-tl" />
      <span className="front-shape front-shape-tr" />
      <span className="front-shape front-shape-bl" />
      <span className="front-shape front-shape-br" />
      <div className="front-inner">
        <header className="front-hero">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={120} height={99} />
          <h1 className="front-name">
            <Wordmark />
          </h1>
          <p className="front-tagline">{APP_TAGLINE}</p>
        </header>
        <div className="area-grid">
          {CARDS.map((card) => (
            <Link key={card.area} href="/login" className={card.className}>
              <span className="area-icon" aria-hidden="true">
                <AreaIcon kind={card.drawing} />
              </span>
              <span className="area-kicker">{APP_NAME}</span>
              <span className="area-name">{card.name}</span>
              <span className="area-line">{card.line}</span>
              <AreaDrawing kind={card.drawing} />
            </Link>
          ))}
        </div>
        <p className="front-request">
          <Link href="/request">Use {APP_NAME} at your school</Link>
        </p>
      </div>
      <footer className="front-footer">
        <p className="front-credit">{PRODUCT_CREDIT}</p>
      </footer>
    </div>
  );
}

function AreaIcon({ kind }: { kind: "laptop" | "checklist" | "books" }) {
  if (kind === "laptop") {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28">
        <rect x="4" y="6" width="20" height="13" rx="2" fill="currentColor" />
        <rect x="2" y="20" width="24" height="3" rx="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "checklist") {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28">
        <rect x="6" y="4" width="16" height="20" rx="2" fill="currentColor" />
        <rect x="10" y="9" width="8" height="2" fill="white" />
        <rect x="10" y="14" width="8" height="2" fill="white" />
      </svg>
    );
  }
  return (
    <svg width="28" height="28" viewBox="0 0 28 28">
      <rect x="5" y="8" width="5" height="14" fill="currentColor" />
      <rect x="12" y="6" width="5" height="16" fill="currentColor" />
      <rect x="19" y="9" width="5" height="13" fill="currentColor" />
    </svg>
  );
}

function AreaDrawing({ kind }: { kind: "laptop" | "checklist" | "books" }) {
  if (kind === "laptop") {
    return (
      <svg className="area-drawing" viewBox="0 0 120 80" aria-hidden="true">
        <rect x="18" y="10" width="84" height="50" rx="6" fill="white" opacity="0.9" />
        <rect x="26" y="18" width="68" height="34" rx="3" fill="#dbe4ff" />
        <rect x="10" y="60" width="100" height="8" rx="3" fill="white" opacity="0.8" />
      </svg>
    );
  }
  if (kind === "checklist") {
    return (
      <svg className="area-drawing" viewBox="0 0 120 80" aria-hidden="true">
        <rect x="16" y="12" width="52" height="56" rx="6" fill="white" opacity="0.9" />
        <rect x="26" y="24" width="10" height="10" rx="2" fill="#7c3aed" />
        <rect x="42" y="26" width="18" height="6" rx="2" fill="#c4b5fd" />
        <rect x="26" y="42" width="10" height="10" rx="2" fill="#7c3aed" />
        <rect x="42" y="44" width="18" height="6" rx="2" fill="#c4b5fd" />
        <rect x="76" y="28" width="28" height="22" rx="4" fill="white" opacity="0.9" />
        <polygon points="86,34 86,44 96,39" fill="#7c3aed" />
      </svg>
    );
  }
  return (
    <svg className="area-drawing" viewBox="0 0 120 80" aria-hidden="true">
      <rect x="22" y="28" width="18" height="36" rx="2" fill="white" opacity="0.95" />
      <rect x="44" y="20" width="18" height="44" rx="2" fill="#d7f3ff" />
      <rect x="66" y="32" width="18" height="32" rx="2" fill="white" opacity="0.9" />
      <rect x="88" y="24" width="14" height="40" rx="2" fill="#b9e7ff" />
    </svg>
  );
}
