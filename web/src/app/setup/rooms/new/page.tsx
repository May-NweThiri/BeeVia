import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { RoomForm } from "@/components/RoomForm";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";

export const instant = false;
export const metadata = setupMetadata;

export default async function NewRoomPage() {
  const { actor } = await requireAdmin();
  return (
    <SetupPage>
      <PageTitle title="Add a room" />
      <BackLink href="/setup/rooms">Back</BackLink>
      <RoomForm disabled={!canWrite(actor)} />
    </SetupPage>
  );
}
