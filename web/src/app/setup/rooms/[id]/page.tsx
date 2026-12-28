import { BackLink } from "@/components/BackLink";
import { InactiveButton } from "@/components/InactiveButton";
import { PageTitle } from "@/components/PageTitle";
import { RoomForm } from "@/components/RoomForm";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listRooms } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function EditRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, allowed } = await requireAdmin();
  const { id } = await params;
  const room = allowed ? (await listRooms(actor)).find((item) => item.id === id) : undefined;

  return (
    <SetupPage>
      {room ? (
        <>
          <PageTitle title={room.name} />
          <BackLink href="/setup/rooms">Back</BackLink>
          <RoomForm room={room} disabled={!canWrite(actor) || !room.active} />
          {room.active ? <InactiveButton kind="room" id={room.id} disabled={!canWrite(actor)} label="Delete" /> : <p>Inactive</p>}
        </>
      ) : (
        <PageTitle title="You cannot open this page." />
      )}
    </SetupPage>
  );
}
