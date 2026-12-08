import { partnerRoute } from "@/server/partner-route";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ redemptionId: string }> },
) {
  const { redemptionId } = await params;
  return partnerRoute((partner) => partner.confirm(request, redemptionId));
}
