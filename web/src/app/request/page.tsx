import { BackLink } from "@/components/BackLink";
import { RequestForm } from "@/components/RequestForm";
import { APP_NAME } from "@/lib/brand";

export const instant = false;

export default function RequestPage() {
  return (
    <div className="front-page">
      <span className="front-shape front-shape-tl" />
      <span className="front-shape front-shape-tr" />
      <span className="front-shape front-shape-bl" />
      <span className="front-shape front-shape-br" />
      <div className="auth-wrap">
        <div className="card auth-card">
          <h1 className="page-title">Use {APP_NAME} at your school</h1>
          <BackLink href="/">Back</BackLink>
          <RequestForm />
        </div>
      </div>
    </div>
  );
}
