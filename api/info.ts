// Vercel function: GET /api/info.
import { withAppCors } from "../server/cors.js";
import { handleInfo } from "../server/handler.js";

process.env.USER_KEYS_ONLY = "1";

export default withAppCors(handleInfo);
