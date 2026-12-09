import { expect, it } from "@effect/vitest";
import { describe } from "vite-plus/test";
import * as Effect from "effect/Effect";
import { FetchHttpClient } from "effect/http";
import * as Layer from "effect/Layer";

import * as WebFetchModule from "./WebFetchService.ts";
import { htmlToText, isPrivateHost, WebFetchError, WebFetchService } from "./WebFetchService.ts";

describe("isPrivateHost", () => {
  it("refuses loopback and private literal hosts", () => {
    expect(isPrivateHost("localhost")).toBe(true);
    expect(isPrivateHost("app.localhost")).toBe(true);
    expect(isPrivateHost("printer.local")).toBe(true);
    expect(isPrivateHost("127.0.0.1")).toBe(true);
    expect(isPrivateHost("10.0.0.5")).toBe(true);
    expect(isPrivateHost("172.20.1.2")).toBe(true);
    expect(isPrivateHost("192.168.1.10")).toBe(true);
    expect(isPrivateHost("::1")).toBe(true);
    expect(isPrivateHost("fe80::1")).toBe(true);
    expect(isPrivateHost("fd00::1")).toBe(true);
  });

  it("allows public hosts", () => {
    expect(isPrivateHost("example.com")).toBe(false);
    expect(isPrivateHost("8.8.8.8")).toBe(false);
    expect(isPrivateHost("172.32.0.1")).toBe(false);
    expect(isPrivateHost("192.169.0.1")).toBe(false);
  });
});

describe("htmlToText", () => {
  it("extracts the title and strips markup, scripts, and styles", () => {
    const html = [
      "<html><head><title>Release &amp; notes</title><style>body{color:red}</style></head>",
      "<body><h1>Hello</h1><script>fetch('/track')</script>",
      "<p>First &lt;paragraph&gt; with <a href='/x'>a link</a>.</p>",
      "<ul><li>One</li><li>Two &#8212; dash</li></ul></body></html>",
    ].join("\n");
    expect(htmlToText(html)).toEqual({
      title: "Release & notes",
      text: "Hello\n\nFirst <paragraph> with a link .\n\nOne\nTwo — dash",
    });
  });

  it("returns no title when the page has none", () => {
    expect(htmlToText("<p>hi</p>").title).toBeUndefined();
  });
});

const layer = WebFetchModule.layer.pipe(Layer.provide(FetchHttpClient.layer));

it.effect("fetchUrl refuses invalid and private URLs before any request", () =>
  Effect.gen(function* () {
    const webFetch = yield* WebFetchService;
    const invalid = yield* Effect.flip(webFetch.fetchUrl({ url: "not a url" }));
    expect(invalid).toBeInstanceOf(WebFetchError);
    expect(invalid.reason).toBe("invalid_url");

    const schemes = yield* Effect.flip(webFetch.fetchUrl({ url: "file:///etc/hosts" }));
    expect(schemes.reason).toBe("invalid_url");

    const loopback = yield* Effect.flip(webFetch.fetchUrl({ url: "http://127.0.0.1:3000/x" }));
    expect(loopback.reason).toBe("private_address");
  }).pipe(Effect.provide(layer)),
);
