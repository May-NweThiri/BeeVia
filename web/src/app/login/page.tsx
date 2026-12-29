import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import { BackLink } from "@/components/BackLink";
import { MainButton } from "@/components/MainButton";
import { SignInForm } from "@/components/SignInForm";
import { Wordmark } from "@/components/Wordmark";
import { firstPage, getActor, homePage } from "@/lib/access";
import { PRODUCT_CREDIT } from "@/lib/brand";

export const instant = false;

export default async function LoginPage() {
  const actor = await getActor();
  if (actor) {
    const next = firstPage(actor) === "/today" ? await homePage(actor) : firstPage(actor);
    if (next !== "/login") redirect(next);
  }

  return (
    <div className="front-page login-page">
      <span className="front-shape front-shape-tl" />
      <span className="front-shape front-shape-tr" />
      <span className="front-shape front-shape-bl" />
      <span className="front-shape front-shape-br" />
      <div className="auth-wrap">
        <div className="card auth-card">
          <div className="sign-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={68} height={56} />
            <Wordmark />
          </div>
          <h1 className="sign-title">Sign in</h1>
          <BackLink href="/">Back</BackLink>
          <p className="sign-lead">We open the right pages for you.</p>
          {actor ? (
            <>
              <p>You cannot use this school yet.</p>
              <form action={signOutAction}>
                <MainButton type="submit">Log out</MainButton>
              </form>
            </>
          ) : (
            <SignInForm />
          )}
        </div>
      </div>
      <footer className="front-footer">
        <p className="front-credit">{PRODUCT_CREDIT}</p>
      </footer>
    </div>
  );
}
