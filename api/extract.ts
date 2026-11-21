// Vercel function: POST /api/extract. Users bring their own AI key, so the deployment needs no secrets.
import { withAppCors } from "../server/cors.js";
import { handleExtract } from "../server/handler.js";

process.env.USER_KEYS_ONLY = "1";

export default withAppCors(handleExtract);
