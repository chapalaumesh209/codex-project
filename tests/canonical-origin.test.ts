import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../src/proxy";

test("Production aliases preserve the UiPath callback path and query on the canonical host", () => {
  const previous = {
    stage: process.env.VERCEL_ENV,
    origin: process.env.APP_URL,
  };
  try {
    process.env.VERCEL_ENV = "production";
    process.env.APP_URL = "https://canonical.example";
    const response = proxy(
      new NextRequest(
        "https://other.example/api/uipath/provision?source=synthetic",
      ),
    );
    assert.equal(response.status, 307);
    assert.equal(
      response.headers.get("location"),
      "https://canonical.example/api/uipath/provision?source=synthetic",
    );
    const unusual = proxy(
      new NextRequest("https://other.example//attacker.example/path"),
    );
    assert.equal(
      new URL(unusual.headers.get("location")!).origin,
      "https://canonical.example",
    );
    assert.equal(
      proxy(new NextRequest("https://canonical.example/mcp")).headers.get(
        "location",
      ),
      null,
    );
    process.env.VERCEL_ENV = "preview";
    assert.equal(
      proxy(new NextRequest("https://preview.example/login")).headers.get(
        "location",
      ),
      null,
    );
  } finally {
    if (previous.stage === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous.stage;
    if (previous.origin === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous.origin;
  }
});
