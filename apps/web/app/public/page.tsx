import { ScaffoldNotice } from "@/components/ui/ScaffoldNotice";

export default function PublicPage() {
  return (
    <ScaffoldNotice title="ShambaShield public view">
      <p>Public pages will show aggregate batch status and proof of payouts only.</p>
      <p>No farmer names, phone numbers, or exact plot locations will appear here.</p>
    </ScaffoldNotice>
  );
}
