import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { SetupList } from "@/components/SetupList";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listRooms } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function RoomsSetupPage() {
  const { actor, allowed } = await requireAdmin();
  const rooms = allowed ? (await listRooms(actor)).filter((room) => room.active) : [];

  return (
    <SetupPage>
      <PageTitle title="Rooms" />
      <BackLink href="/setup">Back</BackLink>
      <div className="setup-actions">
        <Link href="/setup/rooms/new" className="main-button">
          Add
        </Link>
        <Link href="/setup/rooms/import" className="text-button">
          Import from a file
        </Link>
      </div>
      <SetupList
        canDelete={canWrite(actor)}
        items={rooms.map((room) => ({
          id: room.id,
          href: `/setup/rooms/${room.id}`,
          title: room.name,
          detail: room.active ? `Room ${room.number}, ${room.seats} seats` : "Inactive",
          search: `${room.name} ${room.number}`,
          kind: "room",
          active: room.active,
        }))}
      />
    </SetupPage>
  );
}
