import { BackLink } from "@/components/BackLink";

export function Refused({ href }: { href: string }) {
  return (
    <div>
      <h1 className="page-title">You cannot open this page.</h1>
      <p>This page is not part of your work.</p>
      <BackLink href={href}>Back</BackLink>
    </div>
  );
}
