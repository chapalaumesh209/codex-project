// Keep both multipart requests and base64 MCP responses below Vercel's
// default 4.5 MB function payload limit, without paid/beta configuration.
export const MAX_UPLOAD_MIB = 3;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MIB * 1024 * 1024;
