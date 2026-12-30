import { ScaffoldNotice } from "@/components/ui/ScaffoldNotice";

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <ScaffoldNotice title={`Batch ${id}`}>
      <p>Batch status, oracle proposal, challenge window, and payout list are not built yet.</p>
    </ScaffoldNotice>
  );
}
