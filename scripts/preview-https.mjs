// Local production acceptance only. Not a public deployment or TLS service.
import next from "next";
import https from "node:https";
import { readFile } from "node:fs/promises";
const port = Number(process.env.PORT || 3443);
const app = next({ dev: false, hostname: "localhost", port });
await app.prepare();
const server = https.createServer(
  {
    key: await readFile(".local/localhost-key.pem"),
    cert: await readFile(".local/localhost-cert.pem"),
  },
  app.getRequestHandler(),
);
server.listen(port, "127.0.0.1", () =>
  console.log(
    `Local production HTTPS preview ready on https://localhost:${port}`,
  ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => server.close(() => process.exit(0)));
