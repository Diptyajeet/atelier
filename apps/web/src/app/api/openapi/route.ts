import { openApi } from "@/server/public-api";

export const GET = () => Response.json(openApi(), { headers: { "access-control-allow-origin": "*" } });
