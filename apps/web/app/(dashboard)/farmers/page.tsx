import { ScaffoldNotice } from "@/components/ui/ScaffoldNotice";

export default function FarmersPage() {
  return (
    <ScaffoldNotice title="Farmers">
      <p>Farmer list, enrollment form, duplicate checks, and CSV import are not built yet.</p>
      <p>Farmer names and phone numbers stay off chain and are encrypted in PostgreSQL.</p>
    </ScaffoldNotice>
  );
}
