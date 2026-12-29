import { BackLink } from "@/components/BackLink";
import { SetPasswordForm } from "@/components/SetPasswordForm";

export const instant = false;

export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="front-page">
      <span className="front-shape front-shape-tl" />
      <span className="front-shape front-shape-tr" />
      <span className="front-shape front-shape-bl" />
      <span className="front-shape front-shape-br" />
      <div className="auth-wrap">
        <div className="card auth-card">
          <h1 className="page-title">Set a password</h1>
          <BackLink href="/login">Back</BackLink>
          {token ? <SetPasswordForm token={token} /> : <p>This link is no longer valid.</p>}
        </div>
      </div>
    </div>
  );
}
