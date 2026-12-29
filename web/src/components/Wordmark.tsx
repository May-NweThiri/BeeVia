import { APP_NAME } from "@/lib/brand";

export function Wordmark({ area }: { area?: string }) {
  return (
    <span className="wordmark">
      <span className="wordmark-bee">Bee</span>
      <span className="wordmark-hive">Hive</span>
      {area ? <span className="wordmark-area"> {area.replace(`${APP_NAME} `, "")}</span> : null}
    </span>
  );
}
