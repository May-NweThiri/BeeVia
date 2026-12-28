import Link from "next/link";

export function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <p className="back-link">
      <Link className="choice-button" href={href}>
        {children}
      </Link>
    </p>
  );
}
