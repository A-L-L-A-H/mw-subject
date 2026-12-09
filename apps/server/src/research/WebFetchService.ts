import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

export class WebFetchError extends Schema.TaggedError<WebFetchError>()("WebFetchError", {
  reason: Schema.Literals([
    "invalid_url",
    "private_address",
    "http_status",
    "timeout",
    "network",
    "unsupported_content_type",
  ]),
  status: Schema.optional(Schema.Int),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  // @effect-diagnostics-next-line overriddenSchemaConstructor:off
  constructor(
    props: {
      readonly reason: WebFetchError["reason"];
      readonly status?: number;
      readonly message?: string;
      readonly cause?: unknown;
    },
  ) {
    super({
      ...props,
      message: props.message ?? "Failed to fetch the URL.",
    } as any);
  }
}

export interface WebFetchResult {
  readonly url: string;
  readonly title?: string;
  readonly text: string;
  readonly truncated: boolean;
}

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT = "15 seconds";
const DEFAULT_MAX_CHARS = 20_000;
const MAX_MAX_CHARS = 50_000;

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) return false;
  const [a = 0, b = 0] = parts.map(Number);
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** Literal loopback/private hosts are refused; names that merely resolve there are the caller's network, as with the preview browser. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (isPrivateIpv4(host)) return true;
  return host === "::1" || host.startsWith("fe8") || host.startsWith("fe9") || host.startsWith("fea") || host.startsWith("feb") || host.startsWith("fc") || host.startsWith("fd");
}

function parseUrl(raw: string): Effect.Effect<URL, WebFetchError> {
  return Effect.try({
    try: () => new URL(raw),
    catch: () => new WebFetchError({ reason: "invalid_url", message: `Not a valid URL: ${raw}` }),
  }).pipe(
    Effect.filterOrFail(
      (url) => url.protocol === "http:" || url.protocol === "https:",
      (url) =>
        new WebFetchError({
          reason: "invalid_url",
          message: `Only http(s) URLs can be fetched: ${url.href}`,
        }),
    ),
    Effect.filterOrFail(
      (url) => !isPrivateHost(url.hostname),
      (url) =>
        new WebFetchError({
          reason: "private_address",
          message: `Refusing to fetch a private or loopback address: ${url.hostname}`,
        }),
    ),
  );
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

/** Strips an HTML document down to readable plain text. */
export function htmlToText(html: string): { readonly title: string | undefined; readonly text: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch?.[1] === undefined ? undefined : decodeEntities(titleMatch[1]).trim() || undefined;
  const text = decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<head[\s\S]*?<\/head>/i, " ")
      .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|main|blockquote|pre)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n")
    .trim();
  return { title, text };
}

const readCapped = <E>(body: Stream.Stream<Uint8Array, E>, limit: number) =>
  Effect.suspend(() => {
    const chunks: Array<Uint8Array> = [];
    let size = 0;
    let overflow = false;
    return body.pipe(
      Stream.takeWhile((chunk) => {
        size += chunk.byteLength;
        if (size > limit) {
          overflow = true;
          return false;
        }
        chunks.push(chunk);
        return true;
      }),
      Stream.runDrain,
      Effect.map(() => {
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return { bytes, overflow };
      }),
    );
  });

export class WebFetchService extends Context.Service<
  WebFetchService,
  {
    /** Fetches one public http(s) URL (following redirects) and returns readable text. */
    readonly fetchUrl: (input: {
      readonly url: string;
      readonly maxChars?: number;
    }) => Effect.Effect<WebFetchResult, WebFetchError>;
  }
>()("t3/research/WebFetchService") {}

const make = Effect.gen(function* () {
  const http = yield* HttpClient.HttpClient;

  const fetchUrl: WebFetchService["Service"]["fetchUrl"] = Effect.fn("WebFetchService.fetchUrl")(
    function* (input) {
      const maxChars = Math.min(Math.max(input.maxChars ?? DEFAULT_MAX_CHARS, 1), MAX_MAX_CHARS);
      let url = yield* parseUrl(input.url);
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const response = yield* http
          .execute(
            HttpClientRequest.get(url.href, {
              headers: {
                accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
                "user-agent": "T3-Code-WebFetch/1.0",
              },
            }),
          )
          .pipe(
            Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
            Effect.provideService(HttpClient.TracerPropagationEnabled, false),
            Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
            Effect.timeout(REQUEST_TIMEOUT),
            Effect.mapError(
              (cause) =>
                cause._tag === "TimeoutError"
                  ? new WebFetchError({ reason: "timeout", message: `Fetching ${url.href} timed out.` })
                  : new WebFetchError({
                      reason: "network",
                      message: `Fetching ${url.href} failed.`,
                      cause,
                    }),
            ),
          );
        const discard = readCapped(response.stream, 0).pipe(Effect.ignore);
        const location = response.headers.location;
        if (response.status >= 300 && response.status < 400 && location !== undefined) {
          yield* discard;
          if (hop === MAX_REDIRECTS) {
            return yield* new WebFetchError({
              reason: "http_status",
              message: `Too many redirects fetching ${input.url}.`,
            });
          }
          const next = Effect.try({
            try: () => new URL(location, url.href),
            catch: () =>
              new WebFetchError({ reason: "invalid_url", message: `Bad redirect to: ${location}` }),
          });
          url = yield* next.pipe(
            Effect.filterOrFail(
              (candidate) => candidate.protocol === "http:" || candidate.protocol === "https:",
              (candidate) =>
                new WebFetchError({
                  reason: "invalid_url",
                  message: `Redirect to a non-http(s) URL refused: ${candidate.href}`,
                }),
            ),
            Effect.filterOrFail(
              (candidate) => !isPrivateHost(candidate.hostname),
              (candidate) =>
                new WebFetchError({
                  reason: "private_address",
                  message: `Redirect to a private or loopback address refused: ${candidate.hostname}`,
                }),
            ),
          );
          continue;
        }
        if (response.status !== 200) {
          yield* discard;
          return yield* new WebFetchError({
            reason: "http_status",
            status: response.status,
            message: `Fetching ${url.href} answered HTTP ${response.status}.`,
          });
        }
        const contentType = (response.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
        const isHtml = contentType.includes("html");
        const isText =
          contentType.startsWith("text/") ||
          contentType === "application/json" ||
          contentType.endsWith("+json") ||
          contentType.endsWith("+xml") ||
          contentType === "application/xml";
        if (!isHtml && !isText) {
          yield* discard;
          return yield* new WebFetchError({
            reason: "unsupported_content_type",
            message: `Refusing to fetch ${url.href}: it is ${contentType || "an unknown type"}, not a web page. Use the preview_* browser tools or attachments for files.`,
          });
        }
        const { bytes, overflow } = yield* readCapped(response.stream, MAX_BYTES).pipe(
          Effect.mapError(
            (cause) =>
              new WebFetchError({ reason: "network", message: `Reading ${url.href} failed.`, cause }),
          ),
        );
        const decoded = new TextDecoder().decode(bytes);
        const extracted = isHtml ? htmlToText(decoded) : { title: undefined, text: decoded };
        const text =
          extracted.text.length > maxChars ? extracted.text.slice(0, maxChars) : extracted.text;
        return {
          url: url.href,
          ...(extracted.title === undefined ? {} : { title: extracted.title }),
          text,
          truncated: overflow || extracted.text.length > maxChars,
        };
      }
      return yield* new WebFetchError({
        reason: "http_status",
        message: `Too many redirects fetching ${input.url}.`,
      });
    },
  );

  return WebFetchService.of({ fetchUrl });
});

export const layer = Layer.effect(WebFetchService, make);
