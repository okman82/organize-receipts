// Vercel function: /api/share (read-only folder sharing). Uses the project's Blob store (BLOB_READ_WRITE_TOKEN).
import { withAppCors } from "../server/cors.js";
import { handleShare } from "../server/share.js";

export default withAppCors(handleShare);
