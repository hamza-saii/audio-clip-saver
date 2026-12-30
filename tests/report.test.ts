// "Report a problem": what goes into a report (no URL, no personal setting), and the
// links of each channel (pre-filled, decodable, short enough for the channel).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULT_CONFIG } from "../src/shared/config";
import {
  availableChannels,
  buildDiagnostics,
  chromeVersionFrom,
  cleanErrorMessage,
  emailUrl,
  ERROR_MESSAGE_MAX_LENGTH,
  fitInUrl,
  formUrl,
  fullReport,
  GITHUB_ISSUE_FORM,
  githubIssueUrl,
  MAX_URL_LENGTH,
  redactUrls,
  REPO_URL,
  REPORT_CHANNELS,
  settingsSummary,
  toErrorEntries,
  type ReportContent,
} from "../src/shared/report";

const CONTENT: ReportContent = {
  description: "The ZIP was empty\nafter Download all",
  diagnostics: "Extension: Audio Clip Saver 0.2.0\nChrome: 159.0",
  extensionVersion: "0.2.0",
  chromeVersion: "159.0.8154.112 (Google Chrome)",
};

function queryOf(url: string): Record<string, string> {
  const q = url.slice(url.indexOf("?") + 1);
  return Object.fromEntries(
    q.split("&").map((pair) => {
      const [k, v = ""] = pair.split("=");
      return [decodeURIComponent(k), decodeURIComponent(v)];
    })
  );
}

test("redactUrls: http(s), blob:, data: and extension URLs are replaced", () => {
  assert.equal(
    redactUrls(
      "a https://www.messenger.com/t/123?x=1 b blob:https://x.com/u c data:audio/mp4;base64,AAAA d chrome-extension://abc/popup.html"
    ),
    "a <url> b <url> c <url> d <url>"
  );
  assert.equal(redactUrls("HTTP 403 while fetching"), "HTTP 403 while fetching");
});

test("cleanErrorMessage: one line, no URL, bounded length", () => {
  assert.equal(cleanErrorMessage("line 1\n  line 2 http://a.b/c"), "line 1 line 2 <url>");
  const long = cleanErrorMessage("x".repeat(1000));
  assert.equal(long.length, ERROR_MESSAGE_MAX_LENGTH);
  assert.ok(long.endsWith("…"));
});

test("settingsSummary: custom sites are counted, the filename prefix is left out", () => {
  const summary = settingsSummary({
    ...DEFAULT_CONFIG,
    allowedHosts: ["*://*.my-private-host.example/*"],
    filenamePrefix: "jane-doe-voice",
  });
  assert.match(summary, /sites custom \(1\)/);
  assert.match(summary, /exclusions default/);
  assert.doesNotMatch(summary, /my-private-host|jane-doe/);
});

test("buildDiagnostics: versions, settings and errors, never a URL", () => {
  const text = buildDiagnostics({
    extensionVersion: "0.2.0",
    chromeVersion: "159.0",
    os: "linux x86-64",
    config: DEFAULT_CONFIG,
    errors: [
      { at: "2026-12-30T10:00:00.000Z", where: "bulk", message: "#2: HTTP 403" },
      // An entry stored before redaction existed must not leak either
      { at: "2026-12-30T09:00:00.000Z", where: "worker", message: "at https://x.fbcdn.net/v" },
    ],
  });
  assert.match(text, /^Extension: Audio Clip Saver 0\.2\.0$/m);
  assert.match(text, /^Chrome: 159\.0$/m);
  assert.match(text, /^OS: linux x86-64$/m);
  assert.match(text, /network capture on/);
  assert.match(text, /- 2026-12-30T10:00:00\.000Z \[bulk\] #2: HTTP 403/);
  assert.match(text, /\[worker\] at <url>/);
  assert.doesNotMatch(text, /fbcdn/);
});

test("buildDiagnostics: says so when there is no error or no settings", () => {
  const text = buildDiagnostics({
    extensionVersion: "0.2.0",
    chromeVersion: "unknown",
    os: "unknown",
    config: null,
    errors: [],
  });
  assert.match(text, /Settings: could not be read/);
  assert.match(text, /Recent errors: none recorded/);
});

test("toErrorEntries: only well-formed entries", () => {
  assert.deepEqual(toErrorEntries(undefined), []);
  assert.deepEqual(toErrorEntries([{ at: "t", where: "w", message: "m" }, { at: "t" }, 3]), [
    { at: "t", where: "w", message: "m" },
  ]);
});

test("fullReport: description first, a placeholder when it is empty", () => {
  assert.equal(fullReport("  hi ", " d "), "hi\n\n--- Diagnostics ---\nd");
  assert.match(fullReport("", "d"), /^\(no description\)/);
});

test("fitInUrl: returns the text when it fits, else a marked prefix that fits", () => {
  const build = (t: string) => `x:${encodeURIComponent(t)}`;
  assert.equal(fitInUrl("short", 100, build), "short");
  const fitted = fitInUrl("é".repeat(500), 300, build);
  assert.ok(build(fitted).length <= 300);
  assert.match(fitted, /truncated/);
  assert.ok(fitted.startsWith("é"));
});

test("emailUrl: mailto with subject and the full report, spaces as %20", () => {
  const url = emailUrl("reports@example.org", CONTENT);
  assert.ok(url.startsWith("mailto:reports@example.org?"));
  assert.doesNotMatch(url, /\+/); // mail apps would show "+" literally
  const q = queryOf(url);
  assert.equal(q.subject, "Audio Clip Saver: problem report");
  assert.equal(q.body, fullReport(CONTENT.description, CONTENT.diagnostics));
});

test("emailUrl: long diagnostics are cut to fit mail apps, the description is kept", () => {
  const url = emailUrl("r@example.org", { ...CONTENT, diagnostics: "line\n".repeat(2000) });
  assert.ok(url.length <= MAX_URL_LENGTH.email, `length ${String(url.length)}`);
  const body = queryOf(url).body;
  assert.ok(body.startsWith(CONTENT.description));
  assert.match(body, /truncated: use Copy/);
});

test("formUrl: adds the report parameter to a link with or without a query", () => {
  const form = { url: "https://forms.example/f", reportParam: "entry.42" };
  assert.equal(
    queryOf(formUrl(form, CONTENT))["entry.42"],
    fullReport(CONTENT.description, CONTENT.diagnostics)
  );
  const prefilled = formUrl({ ...form, url: "https://forms.example/f?usp=pp_url" }, CONTENT);
  assert.ok(prefilled.startsWith("https://forms.example/f?usp=pp_url&entry.42="));
});

test("githubIssueUrl: fills the issue form fields by id", () => {
  const url = githubIssueUrl(CONTENT);
  assert.ok(url.startsWith(`${REPO_URL}/issues/new?`));
  const q = queryOf(url);
  assert.equal(q.template, "bug_report.yml");
  assert.equal(q.title, "Bug: The ZIP was empty");
  assert.equal(q.what, CONTENT.description);
  assert.equal(q.chrome, CONTENT.chromeVersion);
  assert.equal(q.version, "0.2.0");
  assert.equal(q.logs, CONTENT.diagnostics);
});

test("githubIssueUrl: stays within GitHub's link length", () => {
  const url = githubIssueUrl({ ...CONTENT, diagnostics: "x".repeat(20_000) });
  assert.ok(url.length <= MAX_URL_LENGTH.github);
});

test("GitHub issue form: the template and field ids used by the link exist", () => {
  // A renamed field would silently stop pre-filling the issue
  const yml = readFileSync(`.github/ISSUE_TEMPLATE/${GITHUB_ISSUE_FORM.template}`, "utf8");
  for (const id of Object.values(GITHUB_ISSUE_FORM.fields)) {
    assert.match(yml, new RegExp(`^\\s+id: ${id}$`, "m"), `field id "${id}" missing`);
  }
});

test("availableChannels: email and form only once configured", () => {
  const none = availableChannels({ email: "", form: { url: "", reportParam: "" } });
  assert.deepEqual(none, { email: false, form: false, github: true, store: true });
  const urlOnly = availableChannels({ email: " ", form: { url: "https://f", reportParam: "" } });
  assert.equal(urlOnly.email, false);
  assert.equal(urlOnly.form, false); // no parameter: the report would not be pre-filled
  const all = availableChannels({
    email: "r@example.org",
    form: { url: "https://f", reportParam: "entry.1" },
  });
  assert.equal(all.email, true);
  assert.equal(all.form, true);
});

test("chromeVersionFrom: full version from the brands, else from the user agent", () => {
  assert.equal(
    chromeVersionFrom(
      [
        { brand: "Not A Brand", version: "99.0.0.0" },
        { brand: "Google Chrome", version: "159.0.8154.112" },
      ],
      ""
    ),
    "159.0.8154.112 (Google Chrome)"
  );
  assert.equal(
    chromeVersionFrom(undefined, "Mozilla/5.0 (X11) Chrome/159.0.0.0 Safari/537.36"),
    "159.0.0.0"
  );
  assert.equal(chromeVersionFrom([], "curl"), "unknown");
});

test("REPORT_CHANNELS: the form is configured and pre-fills its Report field", () => {
  assert.equal(availableChannels(REPORT_CHANNELS).form, true);
  const url = formUrl(REPORT_CHANNELS.form, CONTENT);
  assert.ok(url.startsWith("https://docs.google.com/forms/d/e/"));
  // Google Forms only pre-fills fields when the link says so
  assert.match(url, /[?&]usp=pp_url&entry\.552072938=/);
  assert.ok(url.length <= MAX_URL_LENGTH.form);
});
