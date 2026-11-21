// Vercel function: POST /api/extract. Users bring their own AI key, so the deployment needs no secrets.
import { handleExtract } from "../server/handler.js";

process.env.USER_KEYS_ONLY = "1";

export default handleExtract;
