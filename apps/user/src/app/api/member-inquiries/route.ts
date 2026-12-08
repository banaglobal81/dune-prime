import { memberInquiryRoute } from "@/server/member-inquiry-route";

export const GET = memberInquiryRoute("list");
export const POST = memberInquiryRoute("send");
