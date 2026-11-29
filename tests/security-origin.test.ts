import "dotenv/config";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { checkOrigin } from "../src/lib/security";
import { pool } from "../src/lib/db";
after(async () => {
  await pool.end();
});
function configured(mode: string, url: string, fn: () => void) {
  const environment: Record<string, string | undefined> = process.env;
  const previousMode = environment.NODE_ENV,
    previousUrl = environment.APP_URL;
  environment.NODE_ENV = mode;
  environment.APP_URL = url;
  try {
    fn();
  } finally {
    if (previousMode === undefined) delete environment.NODE_ENV;
    else environment.NODE_ENV = previousMode;
    if (previousUrl === undefined) delete environment.APP_URL;
    else environment.APP_URL = previousUrl;
  }
}
test("Development accepts loopback browser aliases only on the configured protocol and port", () =>
  configured("development", "http://localhost:3000", () => {
    assert.doesNotThrow(() =>
      checkOrigin(
        new Request("http://127.0.0.1:3000/api/auth/login", {
          headers: { Origin: "http://127.0.0.1:3000" },
        }),
      ),
    );
    assert.throws(
      () =>
        checkOrigin(
          new Request("http://127.0.0.1:3000/api/auth/login", {
            headers: { Origin: "http://127.0.0.1:4000" },
          }),
        ),
      /origin is not allowed/,
    );
    assert.throws(
      () =>
        checkOrigin(
          new Request("http://127.0.0.1:3000/api/auth/login", {
            headers: { Origin: "https://127.0.0.1:3000" },
          }),
        ),
      /origin is not allowed/,
    );
    assert.throws(
      () =>
        checkOrigin(
          new Request("http://127.0.0.1:3000/api/auth/login", {
            headers: { Origin: "http://attacker.example:3000" },
          }),
        ),
      /origin is not allowed/,
    );
  }));
test("Production retains exact-origin protection even for loopback hostnames", () =>
  configured("production", "https://localhost:3000", () => {
    assert.doesNotThrow(() =>
      checkOrigin(
        new Request("https://localhost:3000/api/auth/login", {
          headers: { Origin: "https://localhost:3000" },
        }),
      ),
    );
    assert.throws(
      () =>
        checkOrigin(
          new Request("https://127.0.0.1:3000/api/auth/login", {
            headers: { Origin: "https://127.0.0.1:3000" },
          }),
        ),
      /origin is not allowed/,
    );
  }));
