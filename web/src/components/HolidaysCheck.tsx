import { markHolidaysAction } from "@/app/setup/actions";
import { MainButton } from "@/components/MainButton";

export function HolidaysCheck({ checked, disabled }: { checked: boolean; disabled: boolean }) {
  if (checked) return <p>Holidays are checked.</p>;
  return (
    <form action={markHolidaysAction}>
      <MainButton type="submit" disabled={disabled}>
        Holidays are checked
      </MainButton>
    </form>
  );
}
