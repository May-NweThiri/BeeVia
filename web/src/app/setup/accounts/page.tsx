import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { InactiveButton } from "@/components/InactiveButton";
import { PageTitle } from "@/components/PageTitle";
import { SetupList } from "@/components/SetupList";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listAccounts } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function AccountsSetupPage() {
  const { actor, allowed } = await requireAdmin();
  const accounts = allowed ? await listAccounts(actor) : [];

  return (
    <SetupPage>
      <PageTitle title="Accounts" />
      <BackLink href="/setup">Back</BackLink>
      <div className="setup-actions">
        <Link href="/setup/accounts/new" className="main-button">
          Add
        </Link>
      </div>
      <SetupList
        items={accounts.map((account) => ({
          id: account.id,
          href: `/setup/accounts#${account.id}`,
          title: account.name,
          detail: account.active ? `${account.role}, ${account.email}` : "Inactive",
          search: `${account.name} ${account.email} ${account.role}`,
        }))}
      />
      <ul className="plain-list">
        {accounts
          .filter((account) => account.active && account.user_id !== actor.userId)
          .map((account) => (
            <li key={account.id}>
              {account.name}
              <InactiveButton kind="account" id={account.id} disabled={!canWrite(actor)} label="Delete" />
            </li>
          ))}
      </ul>
    </SetupPage>
  );
}
