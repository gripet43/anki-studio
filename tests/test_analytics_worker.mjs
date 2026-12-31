/**
 * Behaviour tests for the analytics Worker (scripts/analytics-worker/worker.js).
 *
 * Run: node tests/test_analytics_worker.mjs
 *
 * The Worker is an ES module but lives in a package without "type": "module",
 * so it is loaded through a data: URL instead of a direct import. No network,
 * no Cloudflare credentials and no D1 are involved — only the request gating
 * and the (mocked) batch call are asserted.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(path.join(root, "scripts/analytics-worker/worker.js"), "utf8");
const worker = (await import(`data:text/javascript;base64,${Buffer.from(src).toString("base64")}`)).default;

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function makeEnv(extra = {}) {
  const batches = [];
  return {
    batches,
    ...extra,
    DB: {
      prepare: (sql) => ({ sql, args: [], bind: (...args) => ({ sql, args }) }),
      batch: async (stmts) => {
        batches.push(stmts);
        if (typeof extra.onBatch === "function") {
          return extra.onBatch(stmts);
        }
        return stmts;
      },
    },
  };
}

const validEvent = () => ({
  event: "app_open",
  ts: Math.floor(Date.now() / 1000),
  install_id: "0123456789abcdef0123456789abcdef",
  version: "1.5.5",
  os: "darwin",
  anki_version: "26.9.4",
  locale: "zh-CN",
});

function makeRequest(method, pathname, ua, body) {
  const headers = { "content-type": "application/json" };
  if (ua !== null) headers["user-agent"] = ua;
  return new Request(`https://example.workers.dev${pathname}`, {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body ?? { schema: 1, events: [] }) : undefined,
  });
}

async function call(method, pathname, ua, body) {
  const env = makeEnv();
  const response = await worker.fetch(makeRequest(method, pathname, ua, body), env);
  const payload = await response.json();
  return { status: response.status, payload, writes: env.batches.length };
}

const EVENTS_PATH = "/v1/events";
const good = { schema: 1, events: [validEvent()] };

// 1. Legitimate client — current and older add-on versions.
const current = await call("POST", EVENTS_PATH, "AnkiStudio/1.5.5", good);
check("合法客户端 UA 放行", current.status === 200, `status=${current.status}`);
check("合法请求写入 1 条", current.payload.stored === 1 && current.writes === 1, JSON.stringify(current.payload));

const legacy = await call("POST", EVENTS_PATH, "AnkiStudio/1.4.33", {
  schema: 1,
  events: [{ ...validEvent(), version: "1.4.33" }],
});
check("已装旧版客户端兼容", legacy.status === 200 && legacy.payload.stored === 1, `status=${legacy.status}`);

// 2. Everything else is rejected before the body is parsed or D1 is touched.
const rejected = [
  ["无 UA", null],
  ["curl", "curl/8.7.1"],
  ["python-requests", "python-requests/2.31.0"],
  ["Go 扫描器", "Go-http-client/1.1"],
  ["浏览器跨站请求", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"],
  ["空版本号", "AnkiStudio/"],
  ["前缀伪装", "XAnkiStudio/1.5.5"],
  ["超长 UA", `AnkiStudio/${"9".repeat(200)}`],
];
for (const [name, ua] of rejected) {
  const result = await call("POST", EVENTS_PATH, ua, good);
  check(`拒绝 ${name}`, result.status === 403 && result.writes === 0, `status=${result.status}, writes=${result.writes}`);
}

// 3. The allowlist does not relax the existing event validation.
const badInstall = await call("POST", EVENTS_PATH, "AnkiStudio/1.5.5", {
  schema: 1,
  events: [{ ...validEvent(), install_id: "fake" }],
});
check("合法 UA 下无效 install_id 仍不入库", badInstall.status === 200 && badInstall.payload.stored === 0 && badInstall.writes === 0, JSON.stringify(badInstall.payload));

// 4. Unrelated methods keep their original behaviour (preflight must not break).
const options = await worker.fetch(makeRequest("OPTIONS", EVENTS_PATH, null), makeEnv());
check("OPTIONS 预检不受 UA 限制", options.status === 200);
const get = await call("GET", EVENTS_PATH, "curl/8.7.1");
check("GET 仍返回 404", get.status === 404, `status=${get.status}`);

// 5. Real-time dashboard HTML & protected /v1/stats endpoint.
const dashEnv = makeEnv();
const dashRes = await worker.fetch(new Request("https://example.workers.dev/dashboard"), dashEnv);
const dashHtml = await dashRes.text();
check(
  "/dashboard 返回 200 HTML、安全响应头与 color-scheme 且不触达 D1",
  dashRes.status === 200 &&
    dashRes.headers.get("content-type")?.includes("text/html") &&
    Boolean(dashRes.headers.get("content-security-policy")) &&
    dashRes.headers.get("x-content-type-options") === "nosniff" &&
    dashHtml.includes('name="color-scheme"') &&
    dashEnv.batches.length === 0
);
const scriptMatch = dashHtml.match(/<script>([\s\S]*?)<\/script>/);
let scriptSyntaxOk = false;
if (scriptMatch) {
  try {
    new vm.Script(scriptMatch[1]);
    scriptSyntaxOk = true;
  } catch (err) {
    console.error("Dashboard script syntax error:", err);
  }
}
check(
  "/dashboard 内嵌脚本语法有效且包含独立用户偏好洞察标签页",
  scriptSyntaxOk &&
    dashHtml.includes("用户偏好洞察") &&
    dashHtml.includes('id="paper-card"') &&
    dashHtml.includes("renderInsightsView") &&
    dashHtml.includes("Classic Blue") === false
);

const unconfiguredEnv = makeEnv();
const unconfiguredRes = await worker.fetch(new Request("https://example.workers.dev/v1/stats"), unconfiguredEnv);
check("未配置 DASHBOARD_TOKEN 时 /v1/stats 返回 503 且不查 D1", unconfiguredRes.status === 503 && unconfiguredEnv.batches.length === 0);

const unauthorizedEnv = makeEnv({ DASHBOARD_TOKEN: "secret-123" });
const noTokenRes = await worker.fetch(new Request("https://example.workers.dev/v1/stats"), unauthorizedEnv);
const badTokenRes = await worker.fetch(
  new Request("https://example.workers.dev/v1/stats", { headers: { Authorization: "Bearer wrong" } }),
  unauthorizedEnv
);
check("缺密钥或错密钥访问 /v1/stats 返回 401 且不查 D1", noTokenRes.status === 401 && badTokenRes.status === 401 && unauthorizedEnv.batches.length === 0);

const nowTs = Math.trunc(Date.now() / 1000);
const statsEnv = makeEnv({
  DASHBOARD_TOKEN: "secret-123",
  onBatch: (stmts) => {
    const eventsResults = [
      // Exact duplicate of the first review_session row (should be deduped)
      {
        ts: nowTs - 60,
        install_id: "11111111111111111111111111111111",
        event: "review_session",
        version: "1.10.0",
        os: "darwin",
        anki_version: "26.11",
        locale: "zh-CN",
        tz_offset: 8,
        country: "CN",
        colo: "HKG",
        props: JSON.stringify({ cards_bucket: "21-50" }),
      },
      {
        ts: nowTs - 60,
        install_id: "11111111111111111111111111111111",
        event: "review_session",
        version: "1.10.0",
        os: "darwin",
        anki_version: "26.11",
        locale: "zh-CN",
        tz_offset: 8,
        country: "CN",
        colo: "HKG",
        props: JSON.stringify({ cards_bucket: "21-50" }),
      },
      // Older version/country for 11111111 within range (should NOT double-count version or country)
      {
        ts: nowTs - 150,
        install_id: "11111111111111111111111111111111",
        event: "daily_active",
        version: "1.8.4",
        os: "darwin",
        anki_version: "26.9.4",
        locale: "auto",
        tz_offset: 8,
        country: "US",
        colo: "HKG",
        props: JSON.stringify({
          accent_color: "indigo",
          theme: "auto",
          show_illustrations: true,
          review_dock_position: "bottom",
          answer_button_mode: "binary",
          card_paper_style: "clean",
          compat_mode: false,
          review_swipe_gestures: false,
          review_stage_width: "auto",
          review_content_scale: 100,
          review_font_family: "default",
          review_feedback_sound: false,
          show_review_milestones: true,
          zen_ambience: "silent",
          sidebar_collapsed: false,
        }),
      },
      // 11111111 installed 2 days ago and returned yesterday -> counts as completed D1 retained
      {
        ts: nowTs - 86400,
        install_id: "11111111111111111111111111111111",
        event: "app_open",
        version: "1.8.4",
        os: "darwin",
        anki_version: "26.9.4",
        locale: "zh-CN",
        tz_offset: 8,
        country: "CN",
        colo: "HKG",
        props: null,
      },
      {
        ts: nowTs - 2 * 86400,
        install_id: "11111111111111111111111111111111",
        event: "feature_use",
        version: "1.8.4",
        os: "darwin",
        anki_version: "26.9.4",
        locale: "zh-CN",
        tz_offset: 8,
        country: "CN",
        colo: "HKG",
        props: JSON.stringify({ feature: "onboarding_complete" }),
      },
      {
        ts: nowTs - 120,
        install_id: "22222222222222222222222222222222",
        event: "daily_active",
        version: "1.10.0",
        os: "windows",
        anki_version: "26.11",
        locale: "zh-CN",
        tz_offset: 8,
        country: "JP",
        colo: "NRT",
        props: JSON.stringify({
          accent_color: "emerald",
          theme: "dark",
          show_illustrations: false,
          review_dock_position: "side",
          answer_button_mode: "four",
          card_paper_style: "cotton",
          compat_mode: true,
          review_swipe_gestures: true,
          review_stage_width: "wide",
          review_content_scale: 115,
          review_font_family: "serif",
          review_feedback_sound: true,
          show_review_milestones: false,
          zen_ambience: "rain",
          sidebar_collapsed: true,
        }),
      },
      {
        ts: nowTs - 3600,
        install_id: "22222222222222222222222222222222",
        event: "daily_active",
        version: "1.8.4",
        os: "windows",
        anki_version: "26.9.4",
        locale: "zh-CN",
        tz_offset: 8,
        country: "CN",
        colo: "SIN",
        props: JSON.stringify({
          accent_color: "rose",
          theme: "light",
          show_illustrations: true,
          review_dock_position: "bottom",
          answer_button_mode: "binary",
        }),
      },
      // 33333333 installed 8 days ago and returned yesterday (day+7) -> counts in completed D7 cohort
      {
        ts: nowTs - 86400,
        install_id: "33333333333333333333333333333333",
        event: "app_open",
        version: "1.9.6",
        os: "linux",
        anki_version: "26.11",
        locale: "en",
        tz_offset: 0,
        country: "DE",
        colo: "FRA",
        props: null,
      },
      {
        ts: nowTs - 8 * 86400,
        install_id: "33333333333333333333333333333333",
        event: "app_open",
        version: "1.9.6",
        os: "linux",
        anki_version: "26.11",
        locale: "en",
        tz_offset: 0,
        country: "DE",
        colo: "FRA",
        props: null,
      },
      // Excluded test device
      {
        ts: nowTs - 30,
        install_id: "d31d6419111111111111111111111111",
        event: "app_open",
        version: "1.6.13",
        os: "darwin",
        anki_version: "26.9.4",
        locale: "zh-CN",
        tz_offset: 8,
        country: "US",
        colo: "SJC",
        props: null,
      },
    ];
    if (stmts.length === 2) {
      return [
        {
          results: [
            { install_id: "11111111111111111111111111111111", first_ts: nowTs - 2 * 86400, last_ts: nowTs - 60, props: null },
            { install_id: "22222222222222222222222222222222", first_ts: nowTs - 3600, last_ts: nowTs - 120, props: null },
            { install_id: "33333333333333333333333333333333", first_ts: nowTs - 8 * 86400, last_ts: nowTs - 86400, props: null },
          ],
        },
        { results: eventsResults },
      ];
    }
    return [{ results: eventsResults }];
  },
});
const okStatsRes = await worker.fetch(
  new Request("https://example.workers.dev/v1/stats?range=7d&tz=8&fresh=1&exclude=D31D6419,bad!,abcd1234", {
    headers: { Authorization: "Bearer secret-123" },
  }),
  statsEnv
);
const okStats = await okStatsRes.json();
const versionInstallsSum = (okStats.versions || []).reduce((a, b) => a + b.installs, 0);
const countryInstallsSum = (okStats.countries || []).reduce((a, b) => a + b.installs, 0);
check(
  "合法密钥访问 /v1/stats 准确去重、返回完整队列 D1/D7 留存与漏斗字段",
  okStatsRes.status === 200 &&
    okStats.meta?.installs_table === true &&
    okStats.meta?.deduped_rows === 1 &&
    okStats.summary?.active_15m === 2 &&
    okStats.summary?.dau_today === 2 &&
    okStats.summary?.active_in_range === 3 &&
    okStats.summary?.new_today === 1 &&
    okStats.summary?.d1_cohort_7d === 2 &&
    okStats.summary?.d1_retained_7d === 1 &&
    okStats.summary?.d7_cohort_7d === 1 &&
    okStats.summary?.d7_retained_7d === 1 &&
    okStats.summary?.reviews_in_range === 1 &&
    okStats.funnel?.installed === 3 &&
    okStats.funnel?.onboarding === 1 &&
    okStats.funnel?.completed_session === 1 &&
    Array.isArray(okStats.growth_weekly) &&
    okStats.growth_weekly.length >= 1 &&
    okStats.regional_retention?.zh?.total_installs === 2 &&
    okStats.regional_retention?.overseas?.total_installs === 1 &&
    okStats.regional_retention?.zh?.d1_cohort >= 1 &&
    okStats.regional_retention?.overseas?.d7_retained === 1 &&
    versionInstallsSum === okStats.summary?.active_in_range &&
    countryInstallsSum === okStats.summary?.active_in_range &&
    okStats.versions?.find((x) => x.version === "1.10.0")?.installs === 2 &&
    !okStats.versions?.some((x) => x.version === "1.8.4") &&
    okStats.review_buckets?.[0]?.bucket === "21-50" &&
    okStats.appearance?.reported_installs === 2 &&
    okStats.appearance?.counts?.answer_mode === 2 &&
    okStats.appearance?.illustrations?.total === 2 &&
    okStats.appearance?.illustrations?.disabled === 1 &&
    okStats.appearance?.illustrations?.themed_total === 1 &&
    okStats.appearance?.illustrations?.themed_disabled === 1 &&
    okStats.appearance?.accent_colors?.some((x) => x.accent_color === "emerald" && x.installs === 1) &&
    !okStats.appearance?.accent_colors?.some((x) => x.accent_color === "rose") &&
    okStats.appearance?.dock_positions?.some((x) => x.position === "side" && x.installs === 1) &&
    okStats.appearance?.answer_modes?.some((x) => x.mode === "four" && x.installs === 1) &&
    okStats.appearance?.answer_modes?.some((x) => x.mode === "binary" && x.installs === 1) &&
    okStats.appearance?.counts?.paper_style === 2 &&
    okStats.appearance?.paper_styles?.some((x) => x.style === "cotton" && x.installs === 1) &&
    okStats.appearance?.paper_styles?.some((x) => x.style === "clean" && x.installs === 1) &&
    okStats.appearance?.compat_modes?.some((x) => x.state === "on" && x.installs === 1) &&
    okStats.appearance?.compat_modes?.some((x) => x.state === "off" && x.installs === 1) &&
    okStats.appearance?.swipe_gestures?.some((x) => x.state === "on" && x.installs === 1) &&
    okStats.appearance?.swipe_gestures?.some((x) => x.state === "off" && x.installs === 1) &&
    okStats.appearance?.customized_installs === 2 &&
    okStats.appearance?.stage_widths?.some((x) => x.width === "wide" && x.installs === 1) &&
    okStats.appearance?.stage_widths?.some((x) => x.width === "auto" && x.installs === 1) &&
    okStats.appearance?.content_scales?.some((x) => String(x.scale) === "115" && x.installs === 1) &&
    okStats.appearance?.content_scales?.some((x) => String(x.scale) === "100" && x.installs === 1) &&
    okStats.appearance?.font_families?.some((x) => x.font === "serif" && x.installs === 1) &&
    okStats.appearance?.feedback_sounds?.some((x) => x.state === "on" && x.installs === 1) &&
    okStats.appearance?.review_milestones?.some((x) => x.state === "off" && x.installs === 1) &&
    okStats.appearance?.zen_ambiences?.some((x) => x.scene === "rain" && x.installs === 1) &&
    okStats.appearance?.sidebar_states?.some((x) => x.state === "collapsed" && x.installs === 1) &&
    okStats.appearance?.sidebar_states?.some((x) => x.state === "expanded" && x.installs === 1) &&
    okStats.appearance?.theme_paper_combos?.some((x) => x.accent_color === "emerald" && x.paper_style === "cotton" && x.installs === 1) &&
    okStats.appearance?.theme_paper_combos?.some((x) => x.accent_color === "indigo" && x.paper_style === "clean" && x.installs === 1) &&
    okStats.recent?.find((r) => r.id_prefix === "22222222")?.is_new === true &&
    okStats.recent?.find((r) => r.id_prefix === "11111111" && r.event === "review_session")?.is_new === false &&
    JSON.stringify(okStats.excluded) === JSON.stringify(["d31d6419", "abcd1234"]) &&
    statsEnv.batches.length === 1,
  JSON.stringify(okStats)
);

// Cached second call within 180s should not hit D1 again, and omitted ?tz= must default to UTC+8 (not UTC+0).
const cachedRes = await worker.fetch(
  new Request("https://example.workers.dev/v1/stats?range=today", {
    headers: { Authorization: "Bearer secret-123" },
  }),
  statsEnv
);
const cachedJson = await cachedRes.json();
check(
  "缓存期内切换范围不重复查 D1 且缺省 ?tz= 正确回落 UTC+8",
  cachedRes.status === 200 && statsEnv.batches.length === 1 && cachedJson.tz_hours === 8 && cachedJson.meta?.cache_hit === true,
  `batches=${statsEnv.batches.length}, tz=${cachedJson.tz_hours}, cache_hit=${cachedJson.meta?.cache_hit}`
);

// Legacy fallback when installs table does not exist yet.
let legacyAttempts = 0;
const legacyEnv = makeEnv({
  DASHBOARD_TOKEN: "secret-123",
  onBatch: (stmts) => {
    legacyAttempts += 1;
    if (stmts.some((s) => s.sql.includes("FROM installs"))) {
      throw new Error("D1_ERROR: no such table: installs");
    }
    return [{ results: [] }];
  },
});
const legacyRes = await worker.fetch(
  new Request("https://example.workers.dev/v1/stats?range=today&tz=8&fresh=1", {
    headers: { Authorization: "Bearer secret-123" },
  }),
  legacyEnv
);
const legacyJson = await legacyRes.json();
check(
  "未建 installs 表时自动平滑降级回单表查询",
  legacyRes.status === 200 && legacyJson.meta?.installs_table === false && legacyAttempts === 2,
  `status=${legacyRes.status}, attempts=${legacyAttempts}`
);

const failingD1Env = makeEnv({
  DASHBOARD_TOKEN: "secret-123",
  onBatch: () => {
    throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit.");
  },
});
const d1ErrRes = await worker.fetch(
  new Request("https://example.workers.dev/v1/stats?range=7d&tz=8&fresh=1", {
    headers: { Authorization: "Bearer secret-123" },
  }),
  failingD1Env
);
const d1ErrJson = await d1ErrRes.json();
check(
  "D1 超日读限额时返回 JSON 503 清晰提示而非 HTML 500",
  d1ErrRes.status === 503 && d1ErrJson.error === "d1_daily_quota_exceeded",
  `status=${d1ErrRes.status}, body=${JSON.stringify(d1ErrJson)}`
);

// 6. Client timestamp drift clamping (ts=0 or far future is clamped to server time).
const clampEnv = makeEnv();
const clampRes = await worker.fetch(
  makeRequest("POST", EVENTS_PATH, "AnkiStudio/1.5.9", {
    schema: 1,
    events: [{ ...validEvent(), ts: 0 }],
  }),
  clampEnv
);
const clampedTs = clampEnv.batches[0]?.[0]?.args?.[0];
const nowSec = Math.trunc(Date.now() / 1000);
check(
  "异常客户端时间戳 ts=0 自动回落到服务器当前时间",
  clampRes.status === 200 && Math.abs(clampedTs - nowSec) <= 5,
  `clampedTs=${clampedTs}, now=${nowSec}`
);

// 7. Guard: recursively scan ALL frontend/src/**/*.ts* so no feature key can ever ship without a Chinese label in FEATURE_NAMES.
function walkSourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}
const trackedKeys = new Set();
for (const absPath of walkSourceFiles(path.join(root, "frontend/src"))) {
  const content = readFileSync(absPath, "utf8");
  for (const m of content.matchAll(/feature:\s*['"]([a-z0-9_]+)['"]/g)) trackedKeys.add(m[1]);
  for (const m of content.matchAll(/trackFeature\(\s*['"]([a-z0-9_]+)['"]\s*\)/g)) trackedKeys.add(m[1]);
}
const featBlock = src.match(/const FEATURE_NAMES = \{([\s\S]*?)\};/)?.[1] || "";
const missingLabels = [...trackedKeys].filter((k) => !new RegExp(`\\b${k}\\s*:`).test(featBlock));
check(
  "前端全量源码埋点 feature 键均已在 FEATURE_NAMES 配置中文名",
  trackedKeys.size >= 50 && missingLabels.length === 0,
  `tracked=${trackedKeys.size}, missing=${missingLabels.join(",")}`
);

// 8. Guard: every preference snapshot key in bridge/analytics_service.py ALLOWED_PROP_KEYS must be handled by extractPrefObject in worker.js.
const analyticsPy = readFileSync(path.join(root, "bridge/analytics_service.py"), "utf8");
const allowedPropsBlock = analyticsPy.match(/ALLOWED_PROP_KEYS\s*=\s*\{([\s\S]*?)\}/)?.[1] || "";
const nonPrefPropKeys = new Set(["feature", "cards_bucket", "duration_bucket", "source"]);
const prefPropKeys = [...allowedPropsBlock.matchAll(/"([a-z0-9_]+)"/g)]
  .map((m) => m[1])
  .filter((k) => !nonPrefPropKeys.has(k));
const extractBlock = src.match(/function extractPrefObject\([\s\S]*?\n\}/)?.[0] || "";
const missingPrefKeys = prefPropKeys.filter((k) => !new RegExp(`\\bobj\\.${k}\\b`).test(extractBlock));
check(
  "后端偏好快照键均已在 Worker extractPrefObject 同步解析",
  prefPropKeys.length >= 15 && missingPrefKeys.length === 0,
  `prefKeys=${prefPropKeys.join(",")}, missing=${missingPrefKeys.join(",")}`
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
