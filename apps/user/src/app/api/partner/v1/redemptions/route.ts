import { partnerRoute } from "@/server/partner-route";

export const POST = (request: Request) => partnerRoute((partner) => partner.start(request));
