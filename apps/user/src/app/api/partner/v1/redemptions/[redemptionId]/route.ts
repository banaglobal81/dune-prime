import { partnerRoute } from "@/server/partner-route";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ redemptionId: string }> },
) {
  const { redemptionId } = await params;
  return partnerRoute((partner) => partner.find(request, redemptionId));
}
