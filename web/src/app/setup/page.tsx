import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { readGuide } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function GuidePage() {
  const { actor, allowed } = await requireAdmin();
  const steps = allowed ? await readGuide(actor) : [];

  return (
    <SetupPage>
      <PageTitle title="Setup" />
      <BackLink href="/today">Back</BackLink>
      <p>Follow these steps to enter the school. You can leave and come back.</p>
      <ol className="guide-list">
        {steps.map((step, index) => (
          <li key={step.id} className="card">
            <p className="quiet">Step {index + 1}</p>
            <h2 className="section-title">
              <Link href={step.href}>{step.title}</Link>
            </h2>
            <p>{step.done ? "Done." : "Not done yet."}</p>
          </li>
        ))}
      </ol>
    </SetupPage>
  );
}
