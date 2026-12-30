import { ScaffoldNotice } from "@/components/ui/ScaffoldNotice";

export default async function PublicBatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <ScaffoldNotice title={`Public batch ${id}`}>
      <p>Public batch rules, weather result, and payout totals will appear here.</p>
    </ScaffoldNotice>
  );
}
