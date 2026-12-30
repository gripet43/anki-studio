/**
 * Anki Studio — minimal anonymous analytics endpoint + protected dashboard (Cloudflare Worker + D1).
 *
 * POST /v1/events   { schema: 1, events: [ { event, ts, install_id, version, os, anki_version, locale, props? } ] }
 *                   Requires User-Agent: AnkiStudio/<add-on version>.
 * GET  /dashboard   Self-contained real-time analytics dashboard (HTML).
 * GET  /v1/stats    Aggregated JSON stats for /dashboard (requires Authorization: Bearer <DASHBOARD_TOKEN>).
 *
 * Privacy: validates and stores only the allowlisted fields below. No IP is
 * written to D1. Rows older than 90 days are removed by the cron trigger.
 */

const ALLOWED_EVENTS = new Set(["app_open", "daily_active", "review_session", "feature_use"]);
const MAX_EVENTS = 100;
const RETENTION_DAYS = 90;
const MAX_TS_DRIFT_SEC = 7 * 86400;

// Only the add-on's Python client identifies itself this way. Generic scanners
// (curl / python-requests / Go-http-client) and browser drive-by requests —
// which cannot spoof User-Agent — are rejected before they can reach D1.
// The value is compared for gating and never stored.
const LEGIT_UA_PREFIX = "AnkiStudio/";
const MAX_UA_LENGTH = 80;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "X-Robots-Tag": "noindex, nofollow",
};

const DASHBOARD_SECURITY_HEADERS = {
  ...NO_STORE_HEADERS,
  "Content-Security-Policy":
    "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function json(data, status = 200, extraHeaders = CORS_HEADERS) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function str(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function extractBearerToken(request) {
  const auth = request.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return (request.headers.get("x-dashboard-token") || "").trim();
}

function parseExcludePrefixes(raw) {
  if (!raw || typeof raw !== "string") return [];
  const seen = new Set();
  const out = [];
  for (const part of raw.split(/[\s,]+/)) {
    const clean = part.trim().toLowerCase();
    if (/^[a-f0-9]{4,64}$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 30) break;
    }
  }
  return out;
}

function extractPrefObject(rawProps) {
  let obj = rawProps;
  if (typeof rawProps === "string") {
    try {
      obj = JSON.parse(rawProps);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;
  const out = {};
  if (typeof obj.accent_color === "string" && obj.accent_color) {
    out.accent_color = obj.accent_color.toLowerCase();
  }
  if (typeof obj.theme === "string" && obj.theme) {
    out.theme = obj.theme === "oled" ? "dark" : obj.theme.toLowerCase();
  }
  if (typeof obj.show_illustrations === "boolean") {
    out.show_illustrations = obj.show_illustrations;
  }
  if (typeof obj.review_dock_position === "string" && obj.review_dock_position) {
    out.review_dock_position = obj.review_dock_position.toLowerCase();
  }
  if (typeof obj.answer_button_mode === "string" && obj.answer_button_mode) {
    out.answer_button_mode = obj.answer_button_mode.toLowerCase();
  }
  return Object.keys(out).length ? out : null;
}

function mergePrefs(target, incoming) {
  if (!incoming) return target;
  const out = target || {};
  if (out.accent_color === undefined && incoming.accent_color !== undefined) {
    out.accent_color = incoming.accent_color;
  }
  if (out.theme === undefined && incoming.theme !== undefined) {
    out.theme = incoming.theme;
  }
  if (out.show_illustrations === undefined && incoming.show_illustrations !== undefined) {
    out.show_illustrations = incoming.show_illustrations;
  }
  if (out.review_dock_position === undefined && incoming.review_dock_position !== undefined) {
    out.review_dock_position = incoming.review_dock_position;
  }
  if (out.answer_button_mode === undefined && incoming.answer_button_mode !== undefined) {
    out.answer_button_mode = incoming.answer_button_mode;
  }
  return out;
}

function sanitize(event, serverNow = Math.trunc(Date.now() / 1000)) {
  if (!event || typeof event !== "object") return null;
  const name = str(event.event, 32);
  if (!ALLOWED_EVENTS.has(name)) return null;
  const installId = str(event.install_id, 64);
  if (!/^[a-f0-9]{32,64}$/i.test(installId)) return null;

  // Clamp abnormal client clocks (e.g. ts=0 or >7d drift) back to server time.
  let ts = serverNow;
  if (Number.isFinite(event.ts)) {
    const candidate = Math.trunc(event.ts);
    if (Math.abs(candidate - serverNow) <= MAX_TS_DRIFT_SEC) {
      ts = candidate;
    }
  }

  let props = null;
  if (event.props && typeof event.props === "object") {
    try {
      props = JSON.stringify(event.props).slice(0, 512);
    } catch {
      props = null;
    }
  }
  const tz = Number.isFinite(event.tz_offset) ? Math.max(-12, Math.min(14, Math.trunc(event.tz_offset))) : null;
  return {
    ts,
    install_id: installId,
    event: name,
    version: str(event.version, 32),
    os: str(event.os, 16),
    anki_version: str(event.anki_version, 32),
    locale: str(event.locale, 16),
    tz_offset: tz,
    props,
  };
}

const CACHE_TTL_MS = 180_000;
const MAX_SCAN_ROWS = 50000;
const MAX_RECENT_ROWS = 500;
let cachedSnapshot = null;

function formatDayUTC(unixSec, tzOffsetSec) {
  const d = new Date((unixSec + tzOffsetSec) * 1000);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${y}-${m < 10 ? "0" + m : m}-${day < 10 ? "0" + day : day}`;
}

function addDaysKey(dayKey, deltaDays) {
  const ms = Date.parse(dayKey + "T00:00:00Z");
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + deltaDays * 86400 * 1000);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${y}-${m < 10 ? "0" + m : m}-${day < 10 ? "0" + day : day}`;
}

function weekStartKey(dayKey) {
  const ms = Date.parse(dayKey + "T00:00:00Z");
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const offset = (d.getUTCDay() + 6) % 7; // Monday = 0
  return addDaysKey(dayKey, -offset);
}

function isZhRegion(locale, tzOffset, country) {
  const loc = String(locale || "");
  const c = String(country || "").toUpperCase();
  const tz = tzOffset === null || tzOffset === undefined || tzOffset === "" ? NaN : Number(tzOffset);
  return loc === "zh-CN" || loc === "zh-TW" || tz === 8 || c === "CN" || c === "HK" || c === "TW" || c === "MO";
}

function isMissingInstallsTableError(err) {
  const msg = String(err && err.message ? err.message : err).toLowerCase();
  return msg.includes("no such table") && msg.includes("installs");
}

async function fetchStatsSnapshot(db, neededSince, forceFresh) {
  const nowMs = Date.now();
  if (
    !forceFresh &&
    cachedSnapshot &&
    nowMs - cachedSnapshot.fetchedAt < CACHE_TTL_MS &&
    cachedSnapshot.windowMinTs <= neededSince
  ) {
    return {
      events: cachedSnapshot.events,
      installs: cachedSnapshot.installs,
      hasInstallsTable: cachedSnapshot.hasInstallsTable,
      cacheHit: true,
      cacheAgeSec: Math.max(0, Math.trunc((nowMs - cachedSnapshot.fetchedAt) / 1000)),
    };
  }

  // Prefer reading installs summary table + window-scoped events to stay far below D1 read limits.
  const installsStmt = db.prepare(
    `SELECT install_id, first_ts, last_ts, version, os, anki_version, locale, tz_offset, country, props
     FROM installs`
  );
  const eventsStmt =
    neededSince > 0
      ? db
          .prepare(
            `SELECT ts, install_id, event, version, os, anki_version, locale, tz_offset, country, colo, props
             FROM events
             WHERE ts >= ?
             ORDER BY ts DESC, id DESC
             LIMIT ?`
          )
          .bind(neededSince, MAX_SCAN_ROWS)
      : db
          .prepare(
            `SELECT ts, install_id, event, version, os, anki_version, locale, tz_offset, country, colo, props
             FROM events
             ORDER BY ts DESC, id DESC
             LIMIT ?`
          )
          .bind(MAX_SCAN_ROWS);

  try {
    const batchRes = await db.batch([installsStmt, eventsStmt]);
    if (Array.isArray(batchRes) && batchRes.length >= 2) {
      const installs = Array.isArray(batchRes[0]?.results) ? batchRes[0].results : [];
      const events = Array.isArray(batchRes[1]?.results) ? batchRes[1].results : [];
      cachedSnapshot = {
        fetchedAt: nowMs,
        windowMinTs: neededSince,
        events,
        installs,
        hasInstallsTable: true,
      };
      return { events, installs, hasInstallsTable: true, cacheHit: false, cacheAgeSec: 0 };
    }
    // Single-result test mock fallback (treats batchRes[0] as events table rows).
    const fallbackEvents = Array.isArray(batchRes?.[0]?.results) ? batchRes[0].results : [];
    cachedSnapshot = {
      fetchedAt: nowMs,
      windowMinTs: 0,
      events: fallbackEvents,
      installs: null,
      hasInstallsTable: false,
    };
    return { events: fallbackEvents, installs: null, hasInstallsTable: false, cacheHit: false, cacheAgeSec: 0 };
  } catch (err) {
    if (!isMissingInstallsTableError(err)) throw err;
  }

  // Legacy single-table fallback for self-hosted deployments that haven't migrated schema.sql yet.
  const legacyStmt = db
    .prepare(
      `SELECT ts, install_id, event, version, os, anki_version, locale, tz_offset, country, colo, props
       FROM events
       ORDER BY ts DESC, id DESC
       LIMIT ?`
    )
    .bind(MAX_SCAN_ROWS);
  const res = typeof legacyStmt.all === "function" ? await legacyStmt.all() : (await db.batch([legacyStmt]))[0];
  const events = res && Array.isArray(res.results) ? res.results : [];
  cachedSnapshot = {
    fetchedAt: nowMs,
    windowMinTs: 0,
    events,
    installs: null,
    hasInstallsTable: false,
  };
  return { events, installs: null, hasInstallsTable: false, cacheHit: false, cacheAgeSec: 0 };
}

function aggregateStats(allRows, opts) {
  const {
    now,
    tzHours,
    tzOffsetSec,
    todayStart,
    yesterdayStart,
    rangeParam,
    rangeSince,
    rangeUntil = Infinity,
    trendDays,
    trendSince,
    excludePrefixes,
    installsRows = null,
    hasInstallsTable = false,
    cacheHit = false,
    cacheAgeSec = 0,
  } = opts;

  const wauSince = todayStart - 6 * 86400;
  const mauSince = todayStart - 29 * 86400;
  // Completed 7-day cohorts: exclude incomplete today/yesterday windows so retention never drifts intraday.
  const d1CohortStart = todayStart - 8 * 86400;
  const d1CohortEnd = yesterdayStart;
  const d7CohortStart = todayStart - 14 * 86400;
  const d7CohortEnd = todayStart - 7 * 86400;
  const funnelSince = todayStart - 13 * 86400;

  const active15m = new Set();
  const active1h = new Set();
  const dauToday = new Set();
  const dauYesterday = new Set();
  const wau7d = new Set();
  const mau30d = new Set();
  const activeInRange = new Set();
  const reviewersInRange = new Set();
  const switchNativeInRange = new Set();
  const compatInRange = new Set();
  const regionByInstall = new Map(); // install_id -> "zh" | "overseas"

  const firstSeenTs = new Map(); // install_id -> min ts (accurate across full 90d when installsRows present)
  const userDays = new Map(); // install_id -> Set(dayKey)
  const dayEvents = new Map(); // dayKey -> { users: Set, events: number }

  // Funnel signals across scanned window
  const hasOnboardingComplete = new Set();
  const hasCardReview = new Set();
  const hasReviewSession = new Set();

  const hourlyMap = new Map(); // 0..23 -> { users: Set, events: number }
  const countryEvents = new Map();
  const versionEvents = new Map();
  const latestCountryByInstall = new Map();
  const latestVersionByInstall = new Map();
  const latestOsByInstall = new Map();
  const latestAnkiByInstall = new Map();
  const latestLocaleByInstall = new Map();
  const latestTzByInstall = new Map();

  const bucketMap = new Map();
  const featureMap = new Map();
  const allTimeLatestPrefs = new Map(); // install_id -> latest merged pref snapshot
  const recent = [];

  const seenEventKeys = new Set();
  let dedupedRows = 0;
  let eventsToday = 0;
  let eventsInRange = 0;
  let totalEvents = 0;
  let reviewsInRange = 0;
  let recentTotal = 0;

  const isExcluded = (id) => {
    if (!excludePrefixes.length) return false;
    const lower = id.toLowerCase();
    return excludePrefixes.some((p) => lower.startsWith(p));
  };

  // Seed baseline install metadata from installs summary table (if available).
  if (Array.isArray(installsRows)) {
    for (const inst of installsRows) {
      const id = String(inst.install_id || "");
      if (!id || isExcluded(id)) continue;
      const fts = Number(inst.first_ts || 0);
      const lts = Number(inst.last_ts || 0);
      if (fts > 0) {
        const prev = firstSeenTs.get(id);
        if (prev === undefined || fts < prev) firstSeenTs.set(id, fts);
      }
      if (lts >= wauSince) wau7d.add(id);
      if (lts >= mauSince) mau30d.add(id);
      if (isZhRegion(inst.locale, inst.tz_offset, inst.country)) {
        regionByInstall.set(id, "zh");
      } else if (!regionByInstall.has(id)) {
        regionByInstall.set(id, "overseas");
      }
      const pref = extractPrefObject(inst.props);
      if (pref) {
        allTimeLatestPrefs.set(id, mergePrefs(allTimeLatestPrefs.get(id), pref));
      }
    }
  }

  const bumpMap = (map, key, installId) => {
    let entry = map.get(key);
    if (!entry) {
      entry = { users: new Set(), count: 0 };
      map.set(key, entry);
    }
    entry.users.add(installId);
    entry.count += 1;
  };

  for (const r of allRows) {
    const id = String(r.install_id || "");
    if (!id || isExcluded(id)) continue;

    const ts = Number(r.ts || 0);
    const ev = String(r.event || "");
    const rawProps = typeof r.props === "string" ? r.props : r.props ? String(r.props) : "";
    const dedupeSig = `${id}|${ts}|${ev}|${rawProps}`;
    if (seenEventKeys.has(dedupeSig)) {
      dedupedRows += 1;
      continue;
    }
    seenEventKeys.add(dedupeSig);

    const dayKey = formatDayUTC(ts, tzOffsetSec);
    totalEvents += 1;

    if (isZhRegion(r.locale, r.tz_offset, r.country)) {
      regionByInstall.set(id, "zh");
    } else if (!regionByInstall.has(id)) {
      regionByInstall.set(id, "overseas");
    }

    const prevFirst = firstSeenTs.get(id);
    if (prevFirst === undefined || ts < prevFirst) firstSeenTs.set(id, ts);

    let dSet = userDays.get(id);
    if (!dSet) {
      dSet = new Set();
      userDays.set(id, dSet);
    }
    dSet.add(dayKey);

    if (ts >= now - 900) active15m.add(id);
    if (ts >= now - 3600) active1h.add(id);
    if (ts >= todayStart) {
      dauToday.add(id);
      eventsToday += 1;
    } else if (ts >= yesterdayStart) {
      dauYesterday.add(id);
    }
    if (ts >= wauSince) wau7d.add(id);
    if (ts >= mauSince) mau30d.add(id);

    if (ts >= trendSince) {
      let de = dayEvents.get(dayKey);
      if (!de) {
        de = { users: new Set(), events: 0 };
        dayEvents.set(dayKey, de);
      }
      de.users.add(id);
      de.events += 1;
    }

    let parsedProps = null;
    if (rawProps) {
      try {
        parsedProps = JSON.parse(rawProps);
      } catch {}
    }

    // Funnel event flags (evaluated across scanned rows)
    if (ev === "review_session") {
      hasReviewSession.add(id);
    } else if (ev === "feature_use" && parsedProps && parsedProps.feature) {
      const f = String(parsedProps.feature);
      if (f === "onboarding_complete") hasOnboardingComplete.add(id);
      else if (f === "card_review") hasCardReview.add(id);
    }

    // Track latest known appearance preference per device across all scanned rows (newest-first).
    if (parsedProps) {
      const prefObj = extractPrefObject(parsedProps);
      if (prefObj) {
        allTimeLatestPrefs.set(id, mergePrefs(allTimeLatestPrefs.get(id), prefObj));
      }
    }

    if (ts >= rangeSince && ts < rangeUntil) {
      activeInRange.add(id);
      eventsInRange += 1;
      recentTotal += 1;
      if (recent.length < MAX_RECENT_ROWS) {
        recent.push({
          _full_id: id,
          _day: dayKey,
          ts,
          id_prefix: id.slice(0, 8),
          event: ev,
          version: r.version || "",
          os: r.os || "",
          anki_version: r.anki_version || "",
          locale: r.locale || "",
          tz_offset: r.tz_offset ?? null,
          country: r.country || "",
          colo: r.colo || "",
          props: r.props ?? null,
        });
      }

      const hour = new Date((ts + tzOffsetSec) * 1000).getUTCHours();
      bumpMap(hourlyMap, hour, id);

      const cVal = r.country ? String(r.country) : "??";
      const vVal = r.version ? String(r.version) : "unknown";
      const oVal = r.os ? String(r.os) : "unknown";
      const aVal = r.anki_version ? String(r.anki_version) : "unknown";
      const lVal = r.locale ? String(r.locale) : "unknown";
      const tVal = r.tz_offset ?? null;

      countryEvents.set(cVal, (countryEvents.get(cVal) || 0) + 1);
      versionEvents.set(vVal, (versionEvents.get(vVal) || 0) + 1);

      // Deduplicate stateful device dimensions to each device's latest value in the selected range.
      if (!latestCountryByInstall.has(id) || (latestCountryByInstall.get(id) === "??" && cVal !== "??")) {
        latestCountryByInstall.set(id, cVal);
      }
      if (!latestVersionByInstall.has(id) || (latestVersionByInstall.get(id) === "unknown" && vVal !== "unknown")) {
        latestVersionByInstall.set(id, vVal);
      }
      if (!latestOsByInstall.has(id) || (latestOsByInstall.get(id) === "unknown" && oVal !== "unknown")) {
        latestOsByInstall.set(id, oVal);
      }
      if (!latestAnkiByInstall.has(id) || (latestAnkiByInstall.get(id) === "unknown" && aVal !== "unknown")) {
        latestAnkiByInstall.set(id, aVal);
      }
      if (
        !latestLocaleByInstall.has(id) ||
        ((latestLocaleByInstall.get(id) === "unknown" || latestLocaleByInstall.get(id) === "auto") &&
          lVal !== "unknown" &&
          lVal !== "auto")
      ) {
        latestLocaleByInstall.set(id, lVal);
      }
      if (!latestTzByInstall.has(id) || (latestTzByInstall.get(id) === null && tVal !== null)) {
        latestTzByInstall.set(id, tVal);
      }

      if (ev === "review_session") {
        reviewsInRange += 1;
        reviewersInRange.add(id);
        if (parsedProps && parsedProps.cards_bucket) {
          bumpMap(bucketMap, String(parsedProps.cards_bucket), id);
        }
      } else if (ev === "feature_use" && parsedProps && parsedProps.feature) {
        const fKey = String(parsedProps.feature);
        bumpMap(featureMap, fKey, id);
        if (fKey === "switch_native") switchNativeInRange.add(id);
        else if (fKey === "sandbox_compat") compatInRange.add(id);
      }
    }
  }

  let newToday = 0;
  let newYesterday = 0;
  let newInRange = 0;
  let d1Cohort7d = 0;
  let d1Retained7d = 0;
  let d7Cohort7d = 0;
  let d7Retained7d = 0;
  const newByDay = new Map();

  const funnel = {
    window_days: 14,
    installed: 0,
    onboarding: 0,
    started_review: 0,
    completed_session: 0,
    d1_eligible: 0,
    d1_retained: 0,
  };

  const makeRegBucket = () => ({
    total_installs: 0,
    dau_today: 0,
    active_in_range: 0,
    new_in_range: 0,
    d1_cohort: 0,
    d1_retained: 0,
    d7_cohort: 0,
    d7_retained: 0,
    reviewers_in_range: 0,
    switch_native_in_range: 0,
    compat_in_range: 0,
  });
  const regional_retention = { zh: makeRegBucket(), overseas: makeRegBucket() };

  const firstDayByInstall = new Map();
  for (const [id, fts] of firstSeenTs.entries()) {
    const firstDay = formatDayUTC(fts, tzOffsetSec);
    firstDayByInstall.set(id, firstDay);
    newByDay.set(firstDay, (newByDay.get(firstDay) || 0) + 1);
    if (fts >= todayStart) newToday += 1;
    else if (fts >= yesterdayStart) newYesterday += 1;
    if (fts >= rangeSince && fts < rangeUntil) newInRange += 1;

    const reg = regionByInstall.get(id) === "zh" ? regional_retention.zh : regional_retention.overseas;
    reg.total_installs += 1;
    if (dauToday.has(id)) reg.dau_today += 1;
    if (activeInRange.has(id)) reg.active_in_range += 1;
    if (fts >= rangeSince && fts < rangeUntil) reg.new_in_range += 1;
    if (reviewersInRange.has(id)) reg.reviewers_in_range += 1;
    if (switchNativeInRange.has(id)) reg.switch_native_in_range += 1;
    if (compatInRange.has(id)) reg.compat_in_range += 1;

    const days = userDays.get(id);
    if (fts >= d1CohortStart && fts < d1CohortEnd) {
      d1Cohort7d += 1;
      reg.d1_cohort += 1;
      const nextDay = addDaysKey(firstDay, 1);
      if (days?.has(nextDay)) {
        d1Retained7d += 1;
        reg.d1_retained += 1;
      }
    }
    if (fts >= d7CohortStart && fts < d7CohortEnd) {
      d7Cohort7d += 1;
      reg.d7_cohort += 1;
      const day7 = addDaysKey(firstDay, 7);
      if (days?.has(day7)) {
        d7Retained7d += 1;
        reg.d7_retained += 1;
      }
    }
    if (fts >= funnelSince) {
      funnel.installed += 1;
      if (hasOnboardingComplete.has(id)) funnel.onboarding += 1;
      if (hasCardReview.has(id) || hasReviewSession.has(id)) funnel.started_review += 1;
      if (hasReviewSession.has(id)) funnel.completed_session += 1;
      if (fts < yesterdayStart) {
        funnel.d1_eligible += 1;
        const nextDay = addDaysKey(firstDay, 1);
        if (days?.has(nextDay)) funnel.d1_retained += 1;
      }
    }
  }

  // Weekly growth accounting (WAU / New / Retained / Resurrected / Churned / Quick Ratio)
  const weekUsers = new Map();
  for (const [id, dSet] of userDays.entries()) {
    for (const dk of dSet) {
      const wk = weekStartKey(dk);
      if (!wk) continue;
      let wSet = weekUsers.get(wk);
      if (!wSet) {
        wSet = new Set();
        weekUsers.set(wk, wSet);
      }
      wSet.add(id);
    }
  }
  const sortedWeeks = Array.from(weekUsers.keys()).sort();
  const currentWeekMon = weekStartKey(formatDayUTC(todayStart, tzOffsetSec));
  const growth_weekly_all = [];
  for (let i = 0; i < sortedWeeks.length; i += 1) {
    const wk = sortedWeeks[i];
    const curW = weekUsers.get(wk);
    const prevW = i > 0 ? weekUsers.get(sortedWeeks[i - 1]) : null;
    let newUsers = 0;
    let retained = 0;
    let resurrected = 0;
    for (const u of curW) {
      const fwk = weekStartKey(firstDayByInstall.get(u) || "");
      if (fwk === wk) newUsers += 1;
      if (prevW) {
        if (prevW.has(u)) retained += 1;
        else if (fwk !== wk) resurrected += 1;
      }
    }
    let churned = null;
    let net = null;
    let quick_ratio = null;
    if (prevW) {
      churned = 0;
      for (const u of prevW) {
        if (!curW.has(u)) churned += 1;
      }
      net = curW.size - prevW.size;
      quick_ratio = churned > 0 ? Number(((newUsers + resurrected) / churned).toFixed(2)) : null;
    }
    growth_weekly_all.push({
      week: wk,
      wau: curW.size,
      new_users: newUsers,
      retained,
      resurrected,
      churned,
      net,
      quick_ratio,
      baseline: !prevW,
      partial: wk === currentWeekMon,
    });
  }
  const growth_weekly = growth_weekly_all.slice(-8);

  const annotatedRecent = recent.map(({ _full_id, _day, ...rest }) => {
    const firstDay = firstDayByInstall.get(_full_id) || _day;
    return {
      ...rest,
      is_new: _day === firstDay,
      first_day: firstDay,
      active_days: userDays.get(_full_id)?.size || 1,
    };
  });

  const daily = Array.from(dayEvents.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, info]) => ({
      day,
      dau: info.users.size,
      new_users: newByDay.get(day) || 0,
      events: info.events,
    }));

  const hourly = Array.from(hourlyMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hour, info]) => ({ hour, installs: info.users.size, events: info.count }));

  const countLatestMap = (latestMap, keyName, eventsMap = null, limit = 25) => {
    const counts = new Map();
    for (const val of latestMap.values()) {
      counts.set(val, (counts.get(val) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([k, installs]) =>
        eventsMap
          ? { [keyName]: k, installs, events: eventsMap.get(k) || 0 }
          : { [keyName]: k, installs }
      )
      .sort((a, b) => b.installs - a.installs || (b.events || 0) - (a.events || 0))
      .slice(0, limit);
  };

  const review_buckets = Array.from(bucketMap.entries())
    .map(([bucket, info]) => ({ bucket, installs: info.users.size, sessions: info.count }))
    .sort((a, b) => b.sessions - a.sessions);

  const features = Array.from(featureMap.entries())
    .map(([feature, info]) => ({ feature, installs: info.users.size, uses: info.count }))
    .sort((a, b) => b.installs - a.installs || b.uses - a.uses)
    .slice(0, 100);

  // Build appearance stats for devices active in the selected range (for `all`, include all known installs).
  const prefTargetIds = new Set(activeInRange);
  if (rangeParam === "all") {
    for (const id of allTimeLatestPrefs.keys()) prefTargetIds.add(id);
  }

  const accentCount = new Map();
  const themeCount = new Map();
  const dockCount = new Map();
  const answerModeCount = new Map();
  let prefReportedInstalls = 0;
  const illustrations = {
    total: 0,
    enabled: 0,
    disabled: 0,
    themed_total: 0,
    themed_enabled: 0,
    themed_disabled: 0,
  };
  for (const id of prefTargetIds) {
    const pref = allTimeLatestPrefs.get(id);
    if (!pref) continue;
    prefReportedInstalls += 1;
    if (pref.accent_color) {
      accentCount.set(pref.accent_color, (accentCount.get(pref.accent_color) || 0) + 1);
    }
    if (pref.theme) {
      themeCount.set(pref.theme, (themeCount.get(pref.theme) || 0) + 1);
    }
    if (pref.review_dock_position) {
      dockCount.set(pref.review_dock_position, (dockCount.get(pref.review_dock_position) || 0) + 1);
    }
    if (pref.answer_button_mode) {
      answerModeCount.set(pref.answer_button_mode, (answerModeCount.get(pref.answer_button_mode) || 0) + 1);
    }
    if (typeof pref.show_illustrations === "boolean") {
      illustrations.total += 1;
      if (pref.show_illustrations) illustrations.enabled += 1;
      else illustrations.disabled += 1;
      if (pref.accent_color && pref.accent_color !== "indigo") {
        illustrations.themed_total += 1;
        if (pref.show_illustrations) illustrations.themed_enabled += 1;
        else illustrations.themed_disabled += 1;
      }
    }
  }
  const sortPrefMap = (map, keyName) =>
    Array.from(map.entries())
      .map(([k, installs]) => ({ [keyName]: k, installs }))
      .sort((a, b) => b.installs - a.installs);
  const sumMap = (map) => {
    let total = 0;
    for (const v of map.values()) total += v;
    return total;
  };

  return {
    generated_at: now,
    tz_hours: tzHours,
    range: rangeParam,
    trend_days: trendDays,
    today_start: todayStart,
    excluded: excludePrefixes,
    meta: {
      rows_scanned: allRows.length,
      max_scan_rows: MAX_SCAN_ROWS,
      truncated: allRows.length >= MAX_SCAN_ROWS,
      deduped_rows: dedupedRows,
      cache_hit: Boolean(cacheHit),
      cache_age_sec: Number(cacheAgeSec || 0),
      installs_table: Boolean(hasInstallsTable),
    },
    summary: {
      active_15m: active15m.size,
      active_1h: active1h.size,
      dau_today: dauToday.size,
      dau_yesterday: dauYesterday.size,
      wau_7d: wau7d.size,
      mau_30d: mau30d.size,
      active_in_range: activeInRange.size,
      new_in_range: newInRange,
      events_in_range: eventsInRange,
      total_installs: firstSeenTs.size,
      new_today: newToday,
      new_yesterday: newYesterday,
      events_today: eventsToday,
      total_events: totalEvents,
      reviews_in_range: reviewsInRange,
      reviewers_in_range: reviewersInRange.size,
      d1_cohort_7d: d1Cohort7d,
      d1_retained_7d: d1Retained7d,
      d7_cohort_7d: d7Cohort7d,
      d7_retained_7d: d7Retained7d,
    },
    funnel,
    growth_weekly,
    regional_retention,
    daily,
    hourly,
    countries: countLatestMap(latestCountryByInstall, "country", countryEvents, 30),
    versions: countLatestMap(latestVersionByInstall, "version", versionEvents, 25),
    oses: countLatestMap(latestOsByInstall, "os", null, 10),
    anki_versions: countLatestMap(latestAnkiByInstall, "anki_version", null, 15),
    locales: countLatestMap(latestLocaleByInstall, "locale", null, 16),
    timezones: countLatestMap(latestTzByInstall, "tz_offset", null, 16),
    review_buckets,
    features,
    appearance: {
      reported_installs: prefReportedInstalls,
      counts: {
        accent: sumMap(accentCount),
        theme: sumMap(themeCount),
        illustrations: illustrations.total,
        dock: sumMap(dockCount),
        answer_mode: sumMap(answerModeCount),
      },
      accent_colors: sortPrefMap(accentCount, "accent_color"),
      themes: sortPrefMap(themeCount, "theme"),
      illustrations,
      dock_positions: sortPrefMap(dockCount, "position"),
      answer_modes: sortPrefMap(answerModeCount, "mode"),
    },
    recent_total: recentTotal,
    recent: annotatedRecent,
  };
}

async function handleStats(request, env, url) {
  const expected = typeof env.DASHBOARD_TOKEN === "string" ? env.DASHBOARD_TOKEN.trim() : "";
  if (!expected) {
    return json(
      { error: "dashboard_not_configured", message: "Worker secret DASHBOARD_TOKEN is not set" },
      503,
      NO_STORE_HEADERS
    );
  }
  const provided = extractBearerToken(request);
  if (!provided || !timingSafeEqual(provided, expected)) {
    return json({ error: "unauthorized" }, 401, NO_STORE_HEADERS);
  }

  const now = Math.trunc(Date.now() / 1000);
  const rawTzParam = url.searchParams.get("tz");
  const rawTz = rawTzParam !== null && rawTzParam !== "" ? Number(rawTzParam) : NaN;
  const tzHours = Number.isFinite(rawTz) ? Math.max(-12, Math.min(14, Math.trunc(rawTz))) : 8;
  const tzOffsetSec = tzHours * 3600;
  const localNow = now + tzOffsetSec;
  const todayStart = localNow - (((localNow % 86400) + 86400) % 86400) - tzOffsetSec;
  const yesterdayStart = todayStart - 86400;

  const rangeParam = url.searchParams.get("range") || "7d";
  const rangeMap = {
    today: todayStart,
    yesterday: yesterdayStart,
    "7d": todayStart - 6 * 86400,
    "30d": todayStart - 29 * 86400,
    all: 0,
  };
  const rangeSince = Object.prototype.hasOwnProperty.call(rangeMap, rangeParam) ? rangeMap[rangeParam] : rangeMap["7d"];
  const rangeUntil = rangeParam === "yesterday" ? todayStart : Infinity;
  const trendDays = rangeParam === "30d" || rangeParam === "all" ? 30 : 14;
  const trendSince = todayStart - (trendDays - 1) * 86400;
  const excludePrefixes = parseExcludePrefixes(url.searchParams.get("exclude") || "");
  const forceFresh = url.searchParams.get("fresh") === "1";

  // Earliest event timestamp required for this request (15d covers trend + D1/D7 cohorts + 14d funnel).
  const minWindowSince = rangeParam === "all" ? 0 : Math.min(rangeSince, trendSince, todayStart - 14 * 86400);

  let snap;
  try {
    snap = await fetchStatsSnapshot(env.DB, minWindowSince, forceFresh);
  } catch (err) {
    const rawMsg = String(err && err.message ? err.message : err);
    const isQuota = rawMsg.toLowerCase().includes("daily row read limit") || rawMsg.toLowerCase().includes("exceeded");
    return json(
      {
        error: isQuota ? "d1_daily_quota_exceeded" : "d1_query_failed",
        message: isQuota
          ? "今日 Cloudflare D1 免费读取额度已用完（北京时间次日 08:00 自动重置）；插件用户的正常数据上报不受影响。"
          : "数据库查询暂时繁忙，请稍后重试 (" + rawMsg.slice(0, 120) + ")",
      },
      503,
      NO_STORE_HEADERS
    );
  }

  return json(
    aggregateStats(snap.events, {
      now,
      tzHours,
      tzOffsetSec,
      todayStart,
      yesterdayStart,
      rangeParam,
      rangeSince,
      rangeUntil,
      trendDays,
      trendSince,
      excludePrefixes,
      installsRows: snap.installs,
      hasInstallsTable: snap.hasInstallsTable,
      cacheHit: snap.cacheHit,
      cacheAgeSec: snap.cacheAgeSec,
    }),
    200,
    NO_STORE_HEADERS
  );
}

const DASHBOARD_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>Anki Studio 实时统计看板</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f5f6fa;
      --card: #ffffff;
      --text: #18181b;
      --muted: #64748b;
      --border: #e4e4e7;
      --accent: #4f46e5;
      --accent-soft: rgba(79, 70, 229, 0.12);
      --green: #10b981;
      --green-soft: rgba(16, 185, 129, 0.16);
      --amber: #f59e0b;
      --amber-soft: rgba(245, 158, 11, 0.14);
      --danger: #ef4444;
      --danger-soft: rgba(239, 68, 68, 0.12);
      accent-color: var(--accent);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0c0d12;
        --card: #151720;
        --text: #f4f4f5;
        --muted: #a1a1aa;
        --border: #27272f;
        --accent: #818cf8;
        --accent-soft: rgba(129, 140, 248, 0.16);
        --green: #34d399;
        --green-soft: rgba(52, 211, 153, 0.18);
        --amber-soft: rgba(245, 158, 11, 0.18);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 18px 14px 56px; }
    .topbar {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
      margin-bottom: 10px;
    }
    .title { margin: 0; display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 700; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--green); box-shadow: 0 0 0 4px var(--green-soft); flex-shrink: 0; }
    .dot.busy { background: var(--amber); box-shadow: 0 0 0 4px var(--amber-soft); }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .seg { display: inline-flex; background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 3px; }
    .seg.busy { opacity: 0.65; }
    .seg button {
      border: 0; background: transparent; color: var(--muted); padding: 5px 10px; border-radius: 7px;
      font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; min-height: 26px;
    }
    .seg button[aria-pressed="true"], .seg button.active { background: var(--accent); color: #fff; }
    .btn {
      border: 1px solid var(--border); background: var(--card); color: var(--text);
      padding: 6px 10px; border-radius: 9px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap;
      min-height: 28px;
    }
    .btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    .btn.xs { padding: 3px 8px; font-size: 11px; border-radius: 6px; min-height: 24px; }
    .btn.active-toggle { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
    .btn:disabled { opacity: 0.55; cursor: default; }
    :where(button, input, [tabindex]):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .meta { font-size: 12px; color: var(--muted); margin-bottom: 12px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
    .cap-badge { padding: 1px 7px; border-radius: 99px; font-size: 11px; font-variant-numeric: tabular-nums; border: 1px solid var(--border); background: var(--card); }
    .cap-badge.warn { color: var(--amber); border-color: rgba(245,158,11,.45); background: var(--amber-soft); }
    .cap-badge.danger { color: var(--danger); border-color: rgba(239,68,68,.45); background: var(--danger-soft); }
    .banner-err {
      background: var(--danger-soft); color: var(--danger); border: 1px solid rgba(239,68,68,.28);
      border-radius: 10px; padding: 9px 12px; font-size: 12.5px; margin-bottom: 12px;
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
    }
    .banner-warn {
      background: var(--amber-soft); color: var(--amber); border: 1px solid rgba(245,158,11,.35);
      border-radius: 10px; padding: 8px 12px; font-size: 12px; margin-bottom: 12px;
    }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 11px; margin-bottom: 12px; }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px;
    }
    .kpi-label { font-size: 12px; color: var(--muted); font-weight: 500; }
    .kpi-val { font-size: 26px; font-weight: 700; margin-top: 4px; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .pos { color: var(--green); font-weight: 600; }
    .neg { color: var(--danger); font-weight: 600; }
    .row-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    @media (max-width: 820px) { .row-2 { grid-template-columns: 1fr; } }
    .card h2 {
      margin: 0 0 12px; font-size: 14px; font-weight: 600;
      display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .card-tools { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .sub-h {
      font-size: 11.5px; font-weight: 600; color: var(--muted); letter-spacing: 0.01em;
      margin: 14px 0 8px; padding-top: 12px; border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
    }
    .sub-h.first { margin-top: 0; padding-top: 0; border-top: 0; }
    .legend { display: inline-flex; gap: 10px; font-size: 11px; color: var(--muted); font-weight: 500; }
    .leg-item { display: inline-flex; align-items: center; gap: 4px; }
    .leg-dot { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
    .bar-row { margin-bottom: 9px; }
    .bar-row:last-child { margin-bottom: 0; }
    .bar-head { display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 4px; gap: 8px; }
    .bar-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bar-num { color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .bar-track { height: 6px; border-radius: 99px; background: var(--accent-soft); overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 99px; background: var(--accent); }
    .bar-fill.green { background: var(--green); }
    .bar-fill.amber { background: var(--amber); }
    .feat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 22px; }
    @media (max-width: 760px) { .feat-grid { grid-template-columns: 1fr; gap: 9px; } }
    .feat-grid .bar-row { margin-bottom: 0; }
    .mini-input {
      border: 1px solid var(--border); background: var(--bg); color: var(--text);
      border-radius: 7px; padding: 4px 8px; font-size: 12px; min-height: 26px; width: 165px;
    }
    .chart-wrap { width: 100%; overflow-x: auto; }
    .chart-bars { display: flex; align-items: flex-end; gap: 5px; height: 144px; padding-top: 8px; }
    .day-col { flex: 1; min-width: 14px; display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; }
    .day-val { height: 15px; line-height: 15px; font-size: 10px; color: var(--muted); font-variant-numeric: tabular-nums; margin-bottom: 3px; }
    .bar-stage { width: 100%; height: 96px; display: flex; align-items: flex-end; justify-content: center; border-bottom: 1px solid var(--border); padding-bottom: 1px; }
    .stack-bar { width: 100%; max-width: 24px; display: flex; flex-direction: column; justify-content: flex-end; border-radius: 4px 4px 1px 1px; overflow: hidden; }
    .seg-new { background: var(--green); width: 100%; }
    .seg-ret { background: var(--accent); width: 100%; }
    .hour-bar { width: 100%; max-width: 16px; background: var(--accent); border-radius: 4px 4px 1px 1px; min-height: 2px; opacity: 0.9; }
    .hour-bar.now { background: var(--green); opacity: 1; }
    .hour-bar.zero { opacity: 0.16; }
    .hour-bar.future { background: transparent; border: 1px dashed var(--border); opacity: 0.55; }
    .day-lbl { height: 18px; line-height: 18px; font-size: 10px; color: var(--muted); white-space: nowrap; margin-top: 3px; }
    .day-lbl.now { color: var(--green); font-weight: 700; }
    .table-scroll {
      overflow: auto; max-block-size: min(560px, 72vh);
      border: 1px solid var(--border); border-radius: 10px;
    }
    table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; }
    th, td { text-align: left; padding: 8px 9px; border-bottom: 1px solid var(--border); white-space: nowrap; }
    thead th {
      position: sticky; inset-block-start: 0; z-index: 2;
      background: var(--card); color: var(--muted); font-weight: 600;
      box-shadow: 0 1px 0 var(--border);
    }
    tbody tr:last-child td { border-bottom: 0; }
    tbody tr:hover { background: var(--accent-soft); }
    .id-link {
      border: 0; background: transparent; color: var(--text); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px; padding: 2px 4px; margin: -2px -4px; border-radius: 5px; cursor: pointer;
    }
    .id-link:hover { background: var(--accent-soft); color: var(--accent); text-decoration: underline; }
    .pager {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
      margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted);
    }
    .pager-group { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .pager-info { font-variant-numeric: tabular-nums; }
    .pill {
      display: inline-block; padding: 2px 7px; border-radius: 99px; font-size: 11px; font-weight: 600;
      background: var(--accent-soft); color: var(--accent);
    }
    .pill.green { background: var(--green-soft); color: var(--green); }
    .pill.amber { background: var(--amber-soft); color: var(--amber); }
    .pill.danger { background: var(--danger-soft); color: var(--danger); }
    .pill.muted { background: var(--bg); color: var(--muted); border: 1px solid var(--border); }
    .reg-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    @media (max-width: 520px) { .reg-grid { grid-template-columns: 1fr; } }
    .reg-box { border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; background: var(--bg); }
    .reg-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; gap: 6px; }
    .reg-title { font-size: 12.5px; font-weight: 600; }
    .reg-meta { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .reg-foot { font-size: 11px; color: var(--muted); margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--border); font-variant-numeric: tabular-nums; }
    .compact-table th, .compact-table td { padding: 6px 7px; font-size: 11.5px; font-variant-numeric: tabular-nums; }
    .compact-table-wrap { overflow-x: auto; }
    .mute-btn {
      margin-left: 6px; padding: 2px 6px; min-height: 22px; font-size: 10.5px; border-radius: 5px;
      border: 1px solid transparent; background: transparent; color: var(--muted); cursor: pointer;
      opacity: 0; pointer-events: none; transition: opacity .15s, border-color .15s, color .15s;
    }
    tbody tr:hover .mute-btn, .mute-btn:focus-visible { opacity: 1; pointer-events: auto; border-color: var(--border); }
    .mute-btn:hover { color: var(--danger); border-color: rgba(239,68,68,.4); }
    @media (hover: none), (pointer: coarse) {
      .mute-btn { opacity: 0.85; pointer-events: auto; border-color: var(--border); min-height: 26px; padding: 2px 8px; }
    }
    .chip-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: -2px 0 10px; }
    .chip {
      display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 99px;
      font-size: 11px; background: var(--bg); border: 1px solid var(--border); color: var(--muted);
    }
    .chip.active-filter { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
    .chip button {
      border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 2px; font-size: 13px; line-height: 1;
      min-width: 18px; min-height: 18px;
    }
    .chip button:hover { color: var(--danger); }
    .auth-box {
      max-width: 400px; margin: 10vh auto; background: var(--card); border: 1px solid var(--border);
      border-radius: 16px; padding: 24px;
    }
    .auth-box h1 { margin: 0 0 8px; font-size: 18px; }
    .auth-box p { margin: 0 0 16px; font-size: 13px; color: var(--muted); }
    .field-lbl { display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--text); }
    .input {
      width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--bg); color: var(--text); font-size: 14px; margin-bottom: 12px;
    }
    .err { color: var(--danger); font-size: 12.5px; margin-bottom: 10px; min-height: 18px; }
    .empty { color: var(--muted); font-size: 12.5px; padding: 10px 0; }
    label.chk { font-size: 12px; color: var(--muted); display: inline-flex; align-items: center; gap: 5px; cursor: pointer; white-space: nowrap; }
    @media (max-width: 640px) {
      .kpi-val { font-size: 22px; }
      .title { font-size: 16px; }
      .mini-input { width: 100%; }
    }
  </style>
</head>
<body>
  <div id="app" class="wrap"></div>
  <script>
    const STORAGE_KEY = "anki_studio_dash_token";
    const EXCLUDE_KEY = "anki_studio_dash_exclude";

    const COUNTRY_OVERRIDES = {
      CN: "中国大陆", HK: "中国香港", MO: "中国澳门", TW: "中国台湾",
    };
    const regionDisplay = typeof Intl !== "undefined" && Intl.DisplayNames
      ? new Intl.DisplayNames(["zh-CN"], { type: "region" })
      : null;
    const langDisplay = typeof Intl !== "undefined" && Intl.DisplayNames
      ? new Intl.DisplayNames(["zh-CN"], { type: "language" })
      : null;
    const LOCALE_OVERRIDES = {
      "zh-CN": "简体中文", "zh-TW": "繁体中文", en: "English", auto: "跟随系统",
      ja: "日语", ko: "韩语", de: "德语", fr: "法语", es: "西班牙语", ru: "俄语",
      "pt-BR": "葡萄牙语", it: "意大利语", ar: "阿拉伯语", vi: "越南语", tr: "土耳其语", pl: "波兰语", nl: "荷兰语",
    };
    function codeToFlag(code) {
      if (!/^[A-Z]{2}$/.test(code)) return "🌐";
      return String.fromCodePoint(0x1f1e6 + code.charCodeAt(0) - 65, 0x1f1e6 + code.charCodeAt(1) - 65);
    }
    function fmtCountry(raw) {
      const code = String(raw || "").trim().toUpperCase();
      if (!code || code === "??") return "🌐 未知地区";
      const flag = codeToFlag(code);
      if (COUNTRY_OVERRIDES[code]) return flag + " " + COUNTRY_OVERRIDES[code];
      if (regionDisplay) {
        try {
          const name = regionDisplay.of(code);
          if (name && name !== code) return flag + " " + name;
        } catch {}
      }
      return flag + " " + code;
    }
    function fmtLocale(raw) {
      const val = String(raw || "").trim();
      if (!val || val === "unknown") return "未知";
      if (LOCALE_OVERRIDES[val]) return LOCALE_OVERRIDES[val] + " (" + val + ")";
      if (langDisplay) {
        try {
          const name = langDisplay.of(val);
          if (name && name !== val) return name + " (" + val + ")";
        } catch {}
      }
      return val;
    }
    function fmtVersion(v) {
      return !v || v === "unknown" ? "未知版本" : "v" + v;
    }
    function fmtAnkiVersion(v) {
      return !v || v === "unknown" ? "未知版本" : "Anki " + v;
    }
    const OS_NAMES = {
      darwin: "macOS",
      windows: "Windows",
      linux: "Linux",
      unknown: "未知系统"
    };
    const EVENT_NAMES = {
      app_open: "启动",
      daily_active: "日活",
      review_session: "复习会话",
      feature_use: "功能使用"
    };
    const RANGE_LABELS = {
      today: "今天",
      yesterday: "昨天",
      "7d": "近 7 天",
      "30d": "近 30 天",
      all: "90 天全量"
    };
    const FEATURE_NAMES = {
      card_review: "学习 / 复习卡片",
      library_search: "卡片库搜索",
      quick_add: "快速制卡",
      vacation: "休假模式",
      study_countdown: "学习倒计时",
      relief: "雪崩减负",
      zen_mode: "禅模式",
      low_energy: "轻量复习",
      custom_study: "自定义学习",
      stats_view: "数据统计页",
      decks_view: "牌组管理页",
      command_palette: "Cmd+K 全局搜索",
      sync: "AnkiWeb 同步",
      card_edit: "编辑卡片",
      paste_image: "粘贴图片制卡",
      library_batch: "卡片库批量操作",
      deck_manage: "牌组增删改",
      deck_options: "牌组学习设置",
      zen_ambience: "禅模式白噪音",
      audio_play: "卡片朗读播放",
      audio_autoplay: "自动播音开关",
      undo_review: "撤销评分",
      card_flag: "旗标标记",
      card_suspend: "暂停/恢复卡片",
      card_bury: "搁置卡片",
      mcq_review: "选择题作答",
      ai_skill_export: "导出 AI 制卡 Skill",
      card_forget: "重置卡片进度",
      card_delete: "删除卡片",
      sandbox_compat: "原生兼容沙盒",
      image_lightbox: "图片灯箱缩放",
      swipe_gesture: "卡片滑动手势",
      view_tuning: "复习画幅/字号",
      theme_change: "切换主题/配色",
      language_change: "切换界面语言",
      avatar_custom: "自定义头像",
      sidebar_toggle: "侧边栏缩放",
      import_export: "导入 / 导出",
      maintenance: "数据库维护",
      switch_native: "切回原生界面",
      whats_new_open: "查看更新日志",
      whats_new_cta_countdown: "更新弹窗跳转倒计时",
      onboarding_open: "打开新手引导",
      onboarding_complete: "完成新手引导",
      onboarding_start_study: "引导页一键首刷",
      onboarding_skip: "跳过新手引导",
      quick_guide_open: "常用功能速查",
      native_editor_open: "原生编辑器",
      scratchpad: "草稿纸",
      share_card: "成就分享卡片",
      skip_card_30m: "跳过卡片（30 分钟）"
    };
    const ACCENT_META = {
      indigo:  { name: "Linear 靛蓝 · 纯净默认", short: "靛蓝", color: "#6366f1" },
      emerald: { name: "森林翠绿 · 植物手账", short: "翠绿", color: "#10b981" },
      teal:    { name: "北欧青碧 · 京都和纸", short: "青碧", color: "#14b8a6" },
      amber:   { name: "温暖琥珀 · 窗边咖啡馆", short: "琥珀", color: "#f59e0b" },
      rose:    { name: "柔和珊瑚 · 橘猫伴读", short: "珊瑚", color: "#f43f5e" },
      violet:  { name: "皇家紫罗兰 · 星夜天文台", short: "紫罗兰", color: "#8b5cf6" },
      cyan:    { name: "海洋青蓝 · 云端纸飞机", short: "青蓝", color: "#06b6d4" },
      slate:   { name: "石墨岩灰 · 古典藏书阁", short: "岩灰", color: "#64748b" },
    };
    const THEME_NAMES = { auto: "跟随系统", light: "浅色模式", dark: "深色模式" };
    const DOCK_NAMES = { bottom: "底部控制栏", side: "右侧全高控制栏" };
    const ANSWER_MODE_NAMES = { binary: "双按钮（简洁 2 键）", four: "四按钮（经典 4 键）" };
    const BUCKET_ORDER = ["1-20", "21-50", "51-100", "100+"];

    const state = {
      token: localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY) || "",
      excludedIds: (localStorage.getItem(EXCLUDE_KEY) || "").split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean),
      range: "today",
      hourlyMetric: "installs", // "installs" | "events"
      featureSort: "installs",  // "installs" | "uses"
      featureQuery: "",
      featureExpanded: false,
      showZeroFeatures: false,
      countriesExpanded: false,
      versionsExpanded: false,
      accentExcludeDefault: false,
      recentFilter: "all",
      recentQuery: "",
      recentOnlyNew: false,
      recentDevice: "",
      recentPage: 1,
      recentPageSize: 30,
      loading: false,
      reqSeq: 0,
      abortCtrl: null,
      error: "",
      data: null,
    };

    const app = document.getElementById("app");
    function esc(v) {
      return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }
    function fmtRel(ts) {
      const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(ts || 0));
      if (diff < 60) return diff + " 秒前";
      if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
      if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
      return Math.floor(diff / 86400) + " 天前";
    }
    function fmtTime(ts, tzHours) {
      const d = new Date((Number(ts || 0) + Number(tzHours || 0) * 3600) * 1000);
      const md = pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
      const hm = pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
      const full = d.getUTCFullYear() + "-" + md + " " + hm + ":" + pad2(d.getUTCSeconds());
      const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(ts || 0));
      const label = diff < 3600 ? hm + " · " + fmtRel(ts) : md + " " + hm;
      return { label, full };
    }
    function fmtTz(v) {
      if (v === null || v === undefined || v === "") return "未知";
      const n = Number(v);
      return "UTC" + (n >= 0 ? "+" + n : String(n));
    }
    function fmtOs(v) {
      const k = String(v || "").toLowerCase();
      return OS_NAMES[k] || v || "未知";
    }
    function fmtEvent(v) {
      return EVENT_NAMES[v] || v || "-";
    }
    function fmtFeature(v) {
      return FEATURE_NAMES[v] || v || "-";
    }
    function fmtProps(raw) {
      if (!raw) return "";
      try {
        const obj = JSON.parse(raw);
        if (obj.feature) return FEATURE_NAMES[obj.feature] || obj.feature;
        if (obj.cards_bucket) return obj.cards_bucket + " 张";
        const parts = [];
        if (obj.accent_color) parts.push((ACCENT_META[obj.accent_color] && ACCENT_META[obj.accent_color].short) || obj.accent_color);
        if (obj.theme) parts.push(THEME_NAMES[obj.theme] || obj.theme);
        if (typeof obj.show_illustrations === "boolean") parts.push(obj.show_illustrations ? "插画开" : "插画关");
        if (obj.review_dock_position) parts.push(obj.review_dock_position === "side" ? "右侧栏" : "底栏");
        if (obj.answer_button_mode) parts.push(obj.answer_button_mode === "four" ? "四按钮" : "双按钮");
        return parts.length ? parts.join(" · ") : raw;
      } catch {
        return raw;
      }
    }
    function pad2(n) { return n < 10 ? "0" + n : String(n); }
    function formatDayKey(unixSec, tzHours) {
      const d = new Date((unixSec + tzHours * 3600) * 1000);
      return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
    }
    function pct(part, total) {
      if (!total || total <= 0) return 0;
      return Math.round((part / total) * 100);
    }

    function renderAuth() {
      app.innerHTML = \`
        <main class="auth-box">
          <h1>Anki Studio 实时统计</h1>
          <p>请输入 Worker 环境变量 <code>DASHBOARD_TOKEN</code> 中设置的访问密钥。</p>
          <form id="auth-form">
            <label class="field-lbl" for="tok-input">访问密钥</label>
            <input id="tok-input" class="input" type="password" placeholder="输入访问密钥..." autocomplete="current-password" required />
            <div class="err" role="alert">\${esc(state.error)}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
              <label class="chk"><input id="remember" type="checkbox" checked /> 在本设备记住密钥</label>
              <button class="btn primary" type="submit">进入看板</button>
            </div>
          </form>
        </main>\`;
      document.getElementById("auth-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const val = document.getElementById("tok-input").value.trim();
        if (!val) return;
        const remember = document.getElementById("remember").checked;
        state.token = val;
        state.error = "";
        if (remember) localStorage.setItem(STORAGE_KEY, val);
        else sessionStorage.setItem(STORAGE_KEY, val);
        loadStats();
      });
    }

    function renderBars(items, labelFn, countKey = "installs", extraFn = null, colorClass = "", denomOverride = null) {
      if (!items || !items.length) return '<div class="empty">暂无数据</div>';
      const max = Math.max(1, ...items.map((x) => Number(x[countKey] || 0)));
      const total = denomOverride !== null ? Math.max(1, Number(denomOverride || 0)) : items.reduce((acc, x) => acc + Number(x[countKey] || 0), 0);
      return items.map((item) => {
        const val = Number(item[countKey] || 0);
        const pctWidth = val > 0 ? Math.max(2, Math.round((val / max) * 100)) : 0;
        const share = total > 0 ? Math.min(100, Math.round((val / total) * 100)) : 0;
        const extra = extraFn ? extraFn(item) : "";
        return \`<div class="bar-row">
          <div class="bar-head">
            <span class="bar-name" title="\${esc(labelFn(item))}">\${esc(labelFn(item))}</span>
            <span class="bar-num">\${val} (\${share}%)\${extra ? " · " + esc(extra) : ""}</span>
          </div>
          <div class="bar-track"><div class="bar-fill \${colorClass}" style="width:\${pctWidth}%"></div></div>
        </div>\`;
      }).join("");
    }

    function renderTrend(daily, todayStart, trendDays, tzHours) {
      const byDay = new Map((daily || []).map((d) => [d.day, d]));
      const series = [];
      const count = Math.max(1, Number(trendDays || 14));
      for (let i = count - 1; i >= 0; i -= 1) {
        const key = formatDayKey(todayStart - i * 86400, tzHours);
        const row = byDay.get(key) || { day: key, dau: 0, new_users: 0, events: 0 };
        series.push({
          day: key,
          dau: Number(row.dau || 0),
          new_users: Number(row.new_users || 0),
          events: Number(row.events || 0),
        });
      }
      const maxDau = Math.max(1, ...series.map((d) => d.dau));
      const labelStep = count > 16 ? 5 : 2;
      return '<div class="chart-wrap"><div class="chart-bars">' + series.map((d, idx) => {
        const ret = Math.max(0, d.dau - d.new_users);
        const totalH = d.dau > 0 ? Math.max(4, Math.round((d.dau / maxDau) * 90)) : 2;
        let newH = d.dau > 0 && d.new_users > 0 ? Math.max(2, Math.round((d.new_users / d.dau) * totalH)) : 0;
        if (ret > 0 && newH >= totalH) newH = Math.max(1, totalH - 2);
        const retH = Math.max(0, totalH - newH);
        const showLbl = idx === series.length - 1 || idx % labelStep === 0;
        const label = showLbl ? d.day.slice(5) : "";
        const title = \`\${d.day}：活跃 \${d.dau}（新增 \${d.new_users} / 回访 \${ret}），共 \${d.events} 事件\`;
        return \`<div class="day-col" title="\${esc(title)}">
          <div class="day-val">\${d.dau || ""}</div>
          <div class="bar-stage">
            <div class="stack-bar" style="height:\${totalH}px;opacity:\${d.dau ? 1 : 0.16}">
              \${newH > 0 ? \`<div class="seg-new" style="height:\${newH}px"></div>\` : ""}
              \${retH > 0 ? \`<div class="seg-ret" style="height:\${retH}px"></div>\` : ""}
            </div>
          </div>
          <div class="day-lbl">\${esc(label)}</div>
        </div>\`;
      }).join("") + '</div></div>';
    }

    function renderHourlyContent(d) {
      const byHour = new Map((d.hourly || []).map((h) => [Number(h.hour), h]));
      const metric = state.hourlyMetric;
      const nowHour = new Date((d.generated_at + d.tz_hours * 3600) * 1000).getUTCHours();
      const isToday = d.range === "today";
      const series = [];
      for (let h = 0; h < 24; h += 1) {
        const row = byHour.get(h) || { hour: h, installs: 0, events: 0 };
        series.push({ hour: h, installs: Number(row.installs || 0), events: Number(row.events || 0) });
      }
      const maxVal = Math.max(1, ...series.map((x) => x[metric]));
      return '<div class="chart-wrap"><div class="chart-bars">' + series.map((x) => {
        const val = x[metric];
        const isFuture = isToday && x.hour > nowHour && val === 0;
        const isNow = isToday && x.hour === nowHour;
        const h = val > 0 ? Math.max(4, Math.round((val / maxVal) * 90)) : 2;
        const lbl = x.hour % 3 === 0 || isNow ? pad2(x.hour) : "";
        const cls = isFuture ? "future" : (val === 0 ? "zero" : (isNow ? "now" : ""));
        const title = \`\${pad2(x.hour)}:00 - \${pad2(x.hour)}:59：\${x.installs} 台设备 / \${x.events} 事件\${isFuture ? "（尚未到达）" : isNow ? "（当前小时）" : ""}\`;
        return \`<div class="day-col" style="min-width:11px" title="\${esc(title)}">
          <div class="day-val">\${val || ""}</div>
          <div class="bar-stage">
            <div class="hour-bar \${cls}" style="height:\${h}px"></div>
          </div>
          <div class="day-lbl \${isNow ? "now" : ""}">\${lbl}</div>
        </div>\`;
      }).join("") + '</div></div>';
    }

    function renderWeeklyGrowth(rows, rangeParam) {
      if (!rows || !rows.length) return '<div class="empty">暂无周度增长数据</div>';
      const displayRows = [...rows].reverse();
      const body = displayRows.map((r) => {
        const wkShort = String(r.week || "").slice(5);
        let qrHtml = '<span class="pill muted">—</span>';
        if (r.baseline) {
          qrHtml = '<span class="pill muted">基线周</span>';
        } else if (typeof r.quick_ratio === "number") {
          const cls = r.quick_ratio >= 1.3 ? "green" : (r.quick_ratio >= 0.95 ? "amber" : "danger");
          qrHtml = \`<span class="pill \${cls}">\${r.quick_ratio.toFixed(2)}</span>\`;
        }
        const netHtml = r.net === null || r.net === undefined
          ? "—"
          : (r.net > 0 ? \`<span class="pos">+\${r.net}</span>\` : (r.net < 0 ? \`<span class="neg">\${r.net}</span>\` : "0"));
        return \`<tr>
          <td>\${esc(wkShort)}\${r.partial ? ' <span class="pill muted" style="padding:1px 5px;font-size:10px">进行中</span>' : ""}</td>
          <td><strong>\${Number(r.wau || 0)}</strong></td>
          <td class="pos">+\${Number(r.new_users || 0)}</td>
          <td>\${r.baseline ? "—" : Number(r.retained || 0)}</td>
          <td>\${r.baseline ? "—" : Number(r.resurrected || 0)}</td>
          <td>\${r.churned === null || r.churned === undefined ? "—" : Number(r.churned)}</td>
          <td>\${netHtml}</td>
          <td>\${qrHtml}</td>
        </tr>\`;
      }).join("");
      const hint = (rangeParam === "today" || rangeParam === "yesterday" || rangeParam === "7d")
        ? '<div class="kpi-sub" style="margin-top:8px;">提示：切换至「近 30 天」或「90 天全量」可查看完整多周增长走势</div>'
        : '<div class="kpi-sub" style="margin-top:8px;">Quick Ratio = (新增 + 回流) ÷ 流失；≥1.30 健康扩张，≈1.00 稳态横盘，&lt;0.95 收缩</div>';
      return \`<div class="compact-table-wrap">
        <table class="compact-table">
          <thead>
            <tr>
              <th scope="col">周起始</th>
              <th scope="col">WAU</th>
              <th scope="col">新增</th>
              <th scope="col">留存</th>
              <th scope="col">回流</th>
              <th scope="col">流失</th>
              <th scope="col">净增</th>
              <th scope="col">Quick Ratio</th>
            </tr>
          </thead>
          <tbody>\${body}</tbody>
        </table>
      </div>\${hint}\`;
    }

    function renderRegionalRetention(reg, rangeLbl) {
      if (!reg || (!reg.zh && !reg.overseas)) return '<div class="empty">暂无分区域留存数据</div>';
      const renderSide = (label, b, colorClass) => {
        const s = b || {};
        const d1 = s.d1_cohort > 0 ? Math.round((s.d1_retained / s.d1_cohort) * 100) : null;
        const d7 = s.d7_cohort > 0 ? Math.round((s.d7_retained / s.d7_cohort) * 100) : null;
        const revRate = s.active_in_range > 0 ? Math.round((s.reviewers_in_range / s.active_in_range) * 100) : null;
        const swRate = s.active_in_range > 0 ? Math.round((s.switch_native_in_range / s.active_in_range) * 100) : 0;
        const cmpRate = s.active_in_range > 0 ? Math.round((s.compat_in_range / s.active_in_range) * 100) : 0;
        const row = (name, pctVal, detail, fillCls) => \`<div class="bar-row">
          <div class="bar-head">
            <span class="bar-name">\${esc(name)}</span>
            <span class="bar-num">\${pctVal === null ? "—" : pctVal + "%"}\${detail ? " · " + esc(detail) : ""}</span>
          </div>
          <div class="bar-track"><div class="bar-fill \${fillCls}" style="width:\${pctVal === null ? 0 : Math.min(100, Math.max(pctVal > 0 ? 3 : 0, pctVal))}%"></div></div>
        </div>\`;
        return \`<div class="reg-box">
          <div class="reg-head">
            <span class="reg-title">\${esc(label)}</span>
            <span class="reg-meta">\${esc(rangeLbl)} \${s.active_in_range || 0} 台 · 新 \${s.new_in_range || 0}</span>
          </div>
          \${row("D1 次日留存", d1, \`\${s.d1_retained || 0}/\${s.d1_cohort || 0}\`, colorClass)}
          \${row("D7 七日留存", d7, \`\${s.d7_retained || 0}/\${s.d7_cohort || 0}\`, colorClass)}
          \${row("复习渗透率", revRate, \`\${s.reviewers_in_range || 0}/\${s.active_in_range || 0}\`, "green")}
          <div class="reg-foot">
            累计 \${s.total_installs || 0} 台 · 切回原生 \${swRate}% (\${s.switch_native_in_range || 0}) · 兼容 \${cmpRate}% (\${s.compat_in_range || 0})
          </div>
        </div>\`;
      };
      return \`<div class="reg-grid">
        \${renderSide("国内（中文 / UTC+8）", reg.zh, "")}
        \${renderSide("海外（非东八区）", reg.overseas, "amber")}
      </div>\`;
    }

    function renderFunnel(f) {
      if (!f || !f.installed) return '<div class="empty">近 14 天暂无新安装样本</div>';
      const base = f.installed;
      const steps = [
        { name: "1. 新安装启动", val: f.installed, denom: base, cls: "" },
        { name: "2. 完成新手引导", val: f.onboarding, denom: base, cls: "" },
        { name: "3. 开始学习 / 复习", val: f.started_review, denom: base, cls: "green" },
        { name: "4. 完成 ≥1 次复习会话", val: f.completed_session, denom: base, cls: "green" },
        {
          name: "5. 次日回访（已满次日队列）",
          val: f.d1_retained,
          denom: Math.max(1, f.d1_eligible),
          note: f.d1_eligible ? \`\${f.d1_retained}/\${f.d1_eligible} 人\` : "等待次日窗口",
          cls: "amber",
        },
      ];
      return steps.map((st) => {
        const ratio = st.denom > 0 ? Math.min(100, Math.round((st.val / st.denom) * 100)) : 0;
        const w = st.val > 0 ? Math.max(3, ratio) : 0;
        const right = st.note ? \`\${st.note} (\${ratio}%)\` : \`\${st.val} 人 (\${ratio}%)\`;
        return \`<div class="bar-row">
          <div class="bar-head">
            <span class="bar-name">\${esc(st.name)}</span>
            <span class="bar-num">\${esc(right)}</span>
          </div>
          <div class="bar-track"><div class="bar-fill \${st.cls}" style="width:\${w}%"></div></div>
        </div>\`;
      }).join("");
    }

    function renderAccentBars(items) {
      if (!items || !items.length) return '<div class="empty">暂无主题配色快照</div>';
      const filtered = state.accentExcludeDefault ? items.filter((x) => x.accent_color !== "indigo") : items;
      if (!filtered.length) return '<div class="empty">当前尚无非默认配色样本</div>';
      const max = Math.max(1, ...filtered.map((x) => Number(x.installs || 0)));
      const total = filtered.reduce((acc, x) => acc + Number(x.installs || 0), 0);
      return filtered.map((item) => {
        const meta = ACCENT_META[item.accent_color] || { name: item.accent_color, color: "var(--accent)" };
        const val = Number(item.installs || 0);
        const pctWidth = val > 0 ? Math.max(2, Math.round((val / max) * 100)) : 0;
        const share = total > 0 ? Math.round((val / total) * 100) : 0;
        return \`<div class="bar-row">
          <div class="bar-head">
            <span class="bar-name" style="display:inline-flex;align-items:center;gap:7px;">
              <span style="width:9px;height:9px;border-radius:50%;background:\${esc(meta.color)};display:inline-block;flex-shrink:0;"></span>
              <span>\${esc(meta.name)}</span>
            </span>
            <span class="bar-num">\${val} 台 (\${share}%)</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:\${pctWidth}%;background:\${esc(meta.color)}"></div></div>
        </div>\`;
      }).join("");
    }

    function renderIllustrations(illus) {
      if (!illus || !illus.total) return '<div class="empty">暂无插画开关快照</div>';
      const offPct = Math.round((illus.disabled / illus.total) * 100);
      const onPct = 100 - offPct;
      const themedNote = illus.themed_total > 0
        ? \`7 套插画主题中（不含默认靛蓝）：共 \${illus.themed_total} 台，关闭 \${illus.themed_disabled} 台（\${Math.round((illus.themed_disabled / illus.themed_total) * 100)}%）\`
        : "暂未收到非默认靛蓝主题的插画样本";
      return \`<div class="bar-row">
          <div class="bar-head">
            <span class="bar-name">开启插画</span>
            <span class="bar-num">\${illus.enabled} 台 (\${onPct}%)</span>
          </div>
          <div class="bar-track"><div class="bar-fill green" style="width:\${onPct}%"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-head">
            <span class="bar-name">关闭插画</span>
            <span class="bar-num">\${illus.disabled} 台 (\${offPct}%)</span>
          </div>
          <div class="bar-track"><div class="bar-fill amber" style="width:\${offPct}%"></div></div>
        </div>
        <div class="kpi-sub" style="margin-top:6px;">\${esc(themedNote)}</div>\`;
    }

    function renderHourlyCard() {
      const box = document.getElementById("hourly-card");
      if (!box || !state.data) return;
      const d = state.data;
      box.innerHTML = \`
        <h2>
          <span>24 小时分时段活跃</span>
          <span class="seg" role="group" aria-label="24 小时统计维度">
            <button type="button" data-hmetric="installs" aria-pressed="\${state.hourlyMetric === "installs"}">设备数</button>
            <button type="button" data-hmetric="events" aria-pressed="\${state.hourlyMetric === "events"}">事件数</button>
          </span>
        </h2>
        \${renderHourlyContent(d)}\`;
      box.querySelectorAll("[data-hmetric]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.hourlyMetric = btn.getAttribute("data-hmetric") || "installs";
          renderHourlyCard();
        });
      });
    }

    function renderFeaturesCard() {
      const box = document.getElementById("features-card");
      if (!box || !state.data) return;
      const d = state.data;
      const activeDenom = Math.max(1, Number(d.summary?.active_in_range || 0));
      let list = [...(d.features || [])];
      if (state.showZeroFeatures) {
        const usedSet = new Set(list.map((x) => x.feature));
        const zeros = Object.keys(FEATURE_NAMES)
          .filter((k) => !usedSet.has(k))
          .map((feature) => ({ feature, installs: 0, uses: 0 }));
        list = [...list, ...zeros];
      }
      if (state.featureSort === "uses") {
        list.sort((a, b) => b.uses - a.uses || b.installs - a.installs);
      } else {
        list.sort((a, b) => b.installs - a.installs || b.uses - a.uses);
      }
      const q = state.featureQuery.trim().toLowerCase();
      if (q) {
        list = list.filter((x) => {
          const zh = fmtFeature(x.feature).toLowerCase();
          return zh.includes(q) || String(x.feature).toLowerCase().includes(q);
        });
      }
      const totalCount = list.length;
      const visible = state.featureExpanded || q ? list : list.slice(0, 12);
      const countKey = state.featureSort === "uses" ? "uses" : "installs";
      const denom = state.featureSort === "uses" ? null : activeDenom;
      const extraFn = state.featureSort === "uses" ? (x) => x.installs + " 人" : (x) => x.uses + " 次";

      const listEl = box.querySelector("#features-list");
      const metaEl = box.querySelector("#features-sub");
      const expandBtn = box.querySelector("#toggle-feat-expand");
      const zeroBtn = box.querySelector("#toggle-zero-feat");
      box.querySelectorAll("[data-fsort]").forEach((btn) => {
        const active = btn.getAttribute("data-fsort") === state.featureSort;
        btn.setAttribute("aria-pressed", String(active));
      });
      if (metaEl) {
        metaEl.textContent = state.featureSort === "installs"
          ? \`渗透率 = 使用人数 ÷ 时段活跃 \${activeDenom} 台\`
          : \`按触发次数排序 · 共 \${totalCount} 项\`;
      }
      if (listEl) {
        listEl.innerHTML = visible.length
          ? '<div class="feat-grid">' + renderBars(visible, (x) => fmtFeature(x.feature), countKey, extraFn, "", denom) + '</div>'
          : '<div class="empty">没有匹配的功能项</div>';
      }
      if (expandBtn) {
        if (!q && totalCount > 12) {
          expandBtn.hidden = false;
          expandBtn.textContent = state.featureExpanded ? "收起至 Top 12" : \`展开全部 (\${totalCount})\`;
        } else {
          expandBtn.hidden = true;
        }
      }
      if (zeroBtn) {
        zeroBtn.textContent = state.showZeroFeatures ? "隐藏 0 次" : "含 0 次";
        zeroBtn.classList.toggle("active-toggle", state.showZeroFeatures);
      }
    }

    function renderCountriesCard() {
      const box = document.getElementById("countries-card");
      if (!box || !state.data) return;
      const items = state.data.countries || [];
      const denom = Math.max(1, Number(state.data.summary?.active_in_range || 0));
      const visible = state.countriesExpanded ? items : items.slice(0, 10);
      box.innerHTML = \`
        <h2>
          <span>国家 / 地区分布</span>
          <span class="card-tools">
            <span class="kpi-sub">按最新地区去重 · \${items.length} 个地区</span>
            \${items.length > 10 ? \`<button type="button" id="toggle-countries" class="btn xs">\${state.countriesExpanded ? "收起" : "展开全部"}</button>\` : ""}
          </span>
        </h2>
        \${renderBars(visible, (x) => fmtCountry(x.country), "installs", (x) => x.events + " 事件", "", denom)}\`;
      const btn = box.querySelector("#toggle-countries");
      if (btn) btn.addEventListener("click", () => { state.countriesExpanded = !state.countriesExpanded; renderCountriesCard(); });
    }

    function renderVersionsCard() {
      const box = document.getElementById("versions-card");
      if (!box || !state.data) return;
      const items = state.data.versions || [];
      const denom = Math.max(1, Number(state.data.summary?.active_in_range || 0));
      const visible = state.versionsExpanded ? items : items.slice(0, 10);
      box.innerHTML = \`
        <h2>
          <span>插件版本分布</span>
          <span class="card-tools">
            <span class="kpi-sub">按设备当前版本去重</span>
            \${items.length > 10 ? \`<button type="button" id="toggle-versions" class="btn xs">\${state.versionsExpanded ? "收起" : "展开全部"}</button>\` : ""}
          </span>
        </h2>
        \${renderBars(visible, (x) => fmtVersion(x.version), "installs", (x) => x.events + " 事件", "", denom)}\`;
      const btn = box.querySelector("#toggle-versions");
      if (btn) btn.addEventListener("click", () => { state.versionsExpanded = !state.versionsExpanded; renderVersionsCard(); });
    }

    function renderAccentCard() {
      const box = document.getElementById("accent-card");
      if (!box || !state.data) return;
      const appData = state.data.appearance || {};
      const allAccents = appData.accent_colors || [];
      const nonDefaultTotal = allAccents.filter((x) => x.accent_color !== "indigo").reduce((a, b) => a + Number(b.installs || 0), 0);
      box.innerHTML = \`
        <h2>
          <span>最受欢迎主题配色（8 套）</span>
          <span class="card-tools">
            <span class="kpi-sub">\${state.accentExcludeDefault ? \`非默认配色 \${nonDefaultTotal} 台\` : \`已上报 \${appData.reported_installs || 0} 台\`}</span>
            <button type="button" id="toggle-accent-def" class="btn xs \${state.accentExcludeDefault ? "active-toggle" : ""}">\${state.accentExcludeDefault ? "显示全部 8 套" : "仅看非默认"}</button>
          </span>
        </h2>
        \${renderAccentBars(allAccents)}\`;
      const btn = box.querySelector("#toggle-accent-def");
      if (btn) btn.addEventListener("click", () => { state.accentExcludeDefault = !state.accentExcludeDefault; renderAccentCard(); });
    }

    function renderRecentBody() {
      const d = state.data;
      if (!d) return;
      const q = state.recentQuery.trim().toLowerCase();
      const recentFiltered = (d.recent || []).filter((r) => {
        if (state.recentFilter !== "all" && r.event !== state.recentFilter) return false;
        if (state.recentOnlyNew && !r.is_new) return false;
        if (state.recentDevice && r.id_prefix.toLowerCase() !== state.recentDevice) return false;
        if (q) {
          const hay = [
            r.id_prefix,
            r.version,
            r.os,
            r.anki_version,
            r.country,
            fmtCountry(r.country),
            fmtEvent(r.event),
            fmtProps(r.props),
            r.colo,
          ].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      const totalFiltered = recentFiltered.length;
      const totalPages = Math.max(1, Math.ceil(totalFiltered / state.recentPageSize));
      const safePage = Math.min(Math.max(1, state.recentPage), totalPages);
      state.recentPage = safePage;
      const pageStart = (safePage - 1) * state.recentPageSize;
      const pageItems = recentFiltered.slice(pageStart, pageStart + state.recentPageSize);
      const shownFrom = totalFiltered ? pageStart + 1 : 0;
      const shownTo = Math.min(totalFiltered, pageStart + pageItems.length);
      const cappedNote = (d.recent_total || 0) > (d.recent || []).length
        ? \`（所选时段共 \${d.recent_total} 条，保留最新 \${(d.recent || []).length} 条）\`
        : "";

      const countEl = document.getElementById("recent-count");
      if (countEl) countEl.textContent = \`共 \${totalFiltered} 条\${cappedNote}\`;

      const chipsEl = document.getElementById("recent-chips");
      if (chipsEl) {
        const parts = [];
        if (state.recentDevice) {
          parts.push(\`<span class="chip active-filter">追踪设备 <code>\${esc(state.recentDevice)}</code><button type="button" id="clear-dev-filter" aria-label="清除设备追踪">×</button></span>\`);
        }
        if (state.excludedIds.length) {
          parts.push('<span class="kpi-sub">已屏蔽设备：</span>');
          state.excludedIds.forEach((id) => {
            parts.push(\`<span class="chip"><code>\${esc(id)}</code><button type="button" data-unhide-id="\${esc(id)}" aria-label="恢复设备 \${esc(id)}">×</button></span>\`);
          });
          parts.push('<button type="button" id="unhide-all" class="btn xs">全部恢复</button>');
        }
        chipsEl.innerHTML = parts.length ? '<div class="chip-row">' + parts.join("") + '</div>' : "";
      }

      const tbody = document.getElementById("recent-tbody");
      if (tbody) {
        tbody.innerHTML = pageItems.length ? pageItems.map((r) => {
          const tm = fmtTime(r.ts, d.tz_hours);
          const userTip = (r.first_day ? "首次活跃：" + r.first_day : "") + (r.active_days ? " · 累计活跃 " + r.active_days + " 天" : "") + "（点击追踪该设备）";
          return \`<tr>
            <td title="\${esc(tm.full)}">\${esc(tm.label)}</td>
            <td>
              <button type="button" class="id-link" data-track-id="\${esc(r.id_prefix)}" title="\${esc(userTip)}">\${esc(r.id_prefix)}</button>\${r.is_new ? \`<span class="pill green" style="margin-left:5px;padding:1px 6px" title="\${esc(userTip)}">新</span>\` : ""}<button type="button" class="mute-btn" data-hide-id="\${esc(r.id_prefix)}" title="屏蔽此测试设备（全盘统计同步剔除）">屏蔽</button>
            </td>
            <td><span class="pill \${r.event === "review_session" ? "green" : ""}">\${esc(fmtEvent(r.event))}</span></td>
            <td>\${esc(fmtVersion(r.version))}</td>
            <td>\${esc(fmtOs(r.os))}\${r.anki_version ? " · " + esc(r.anki_version) : ""}</td>
            <td>\${esc(fmtLocale(r.locale))}</td>
            <td>\${esc(fmtCountry(r.country))} (\${esc(fmtTz(r.tz_offset))})</td>
            <td>\${esc(r.colo || "-")}</td>
            <td><code>\${esc(fmtProps(r.props))}</code></td>
          </tr>\`;
        }).join("") : '<tr><td colspan="9" class="empty">当前筛选条件下暂无记录</td></tr>';
      }

      const pager = document.getElementById("recent-pager");
      if (pager) {
        pager.innerHTML = \`
          <span class="pager-info">第 \${shownFrom}–\${shownTo} 条 / 共 \${totalFiltered} 条</span>
          <div class="pager-group">
            <span class="seg" role="group" aria-label="每页条数">
              \${[30, 50, 100].map((sz) =>
                \`<button type="button" data-ps="\${sz}" aria-pressed="\${state.recentPageSize === sz}">\${sz}条</button>\`
              ).join("")}
            </span>
            <button type="button" class="btn xs" data-pg="1" \${safePage <= 1 ? "disabled" : ""}>首页</button>
            <button type="button" class="btn xs" data-pg="\${safePage - 1}" \${safePage <= 1 ? "disabled" : ""}>上一页</button>
            <span class="pager-info">\${safePage} / \${totalPages}</span>
            <button type="button" class="btn xs" data-pg="\${safePage + 1}" \${safePage >= totalPages ? "disabled" : ""}>下一页</button>
            <button type="button" class="btn xs" data-pg="\${totalPages}" \${safePage >= totalPages ? "disabled" : ""}>末页</button>
          </div>\`;
      }

      const clearDev = document.getElementById("clear-dev-filter");
      if (clearDev) clearDev.addEventListener("click", () => { state.recentDevice = ""; state.recentPage = 1; renderRecentBody(); });
      document.querySelectorAll("[data-track-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = String(btn.getAttribute("data-track-id") || "").trim().toLowerCase();
          state.recentDevice = state.recentDevice === id ? "" : id;
          state.recentPage = 1;
          renderRecentBody();
        });
      });
      document.querySelectorAll("[data-hide-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = String(btn.getAttribute("data-hide-id") || "").trim().toLowerCase();
          if (id && !state.excludedIds.includes(id)) {
            if (state.excludedIds.length >= 30) {
              state.error = "最多同时屏蔽 30 台设备，请先恢复部分设备";
              renderDashboard();
              return;
            }
            state.excludedIds = [...state.excludedIds, id];
            localStorage.setItem(EXCLUDE_KEY, state.excludedIds.join(","));
            if (state.recentDevice === id) state.recentDevice = "";
            state.recentPage = 1;
            loadStats();
          }
        });
      });
      document.querySelectorAll("[data-unhide-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = String(btn.getAttribute("data-unhide-id") || "").trim().toLowerCase();
          state.excludedIds = state.excludedIds.filter((x) => x !== id);
          if (state.excludedIds.length) localStorage.setItem(EXCLUDE_KEY, state.excludedIds.join(","));
          else localStorage.removeItem(EXCLUDE_KEY);
          state.recentPage = 1;
          loadStats();
        });
      });
      const unhideAllBtn = document.getElementById("unhide-all");
      if (unhideAllBtn) {
        unhideAllBtn.addEventListener("click", () => {
          state.excludedIds = [];
          localStorage.removeItem(EXCLUDE_KEY);
          state.recentPage = 1;
          loadStats();
        });
      }
      document.querySelectorAll("[data-ps]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.recentPageSize = Number(btn.getAttribute("data-ps")) || 30;
          state.recentPage = 1;
          renderRecentBody();
        });
      });
      document.querySelectorAll("[data-pg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = Number(btn.getAttribute("data-pg")) || 1;
          if (next !== state.recentPage) {
            state.recentPage = next;
            renderRecentBody();
            const el = document.getElementById("recent-card");
            if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      });
    }

    function renderDashboard() {
      const d = state.data;
      const s = d.summary;
      const meta = d.meta || {};
      const dauDiff = s.dau_today - s.dau_yesterday;
      const dauDiffHtml = dauDiff === 0 ? "与昨日持平" : (dauDiff > 0 ? \`<span class="pos">+\${dauDiff}</span>\` : \`<span class="neg">\${dauDiff}</span>\`);
      const newDiff = s.new_today - s.new_yesterday;
      const newDiffHtml = newDiff === 0 ? "与昨日持平" : (newDiff > 0 ? \`<span class="pos">+\${newDiff}</span>\` : \`<span class="neg">\${newDiff}</span>\`);
      const d1Pct = s.d1_cohort_7d > 0 ? Math.round((s.d1_retained_7d / s.d1_cohort_7d) * 100) + "%" : "—";
      const d7Pct = s.d7_cohort_7d > 0 ? Math.round((s.d7_retained_7d / s.d7_cohort_7d) * 100) + "%" : "—";
      const stickinessMau = s.mau_30d > 0 ? Math.round((s.dau_today / s.mau_30d) * 100) + "%" : "—";
      const reviewRate = s.active_in_range > 0 ? Math.round((s.reviewers_in_range / s.active_in_range) * 100) + "%" : "—";
      const updated = new Date(d.generated_at * 1000).toLocaleTimeString();
      const rangeLbl = RANGE_LABELS[d.range] || d.range;
      const isTodayRange = d.range === "today";

      const scanRatio = meta.max_scan_rows ? meta.rows_scanned / meta.max_scan_rows : 0;
      const capClass = meta.truncated ? "danger" : (scanRatio >= 0.8 ? "warn" : "");
      const capText = meta.max_scan_rows
        ? \`本次扫描 \${Number(meta.rows_scanned || 0).toLocaleString()} / \${Number(meta.max_scan_rows).toLocaleString()} 行\${meta.installs_table ? " · installs 加速" : ""}\`
        : "";
      const cacheText = meta.cache_hit ? \`命中缓存（\${meta.cache_age_sec}s 前）\` : "实时查询";

      const sortedBuckets = [...(d.review_buckets || [])].sort((a, b) => {
        const ia = BUCKET_ORDER.indexOf(a.bucket);
        const ib = BUCKET_ORDER.indexOf(b.bucket);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
      const appCounts = (d.appearance && d.appearance.counts) || {};
      const activeDenom = Math.max(1, Number(s.active_in_range || 0));

      app.innerHTML = \`
        <header class="topbar">
          <h1 class="title"><span class="dot \${state.loading ? "busy" : ""}" aria-hidden="true"></span> Anki Studio 实时用户看板</h1>
          <div class="controls">
            <div class="seg \${state.loading ? "busy" : ""}" role="group" aria-label="统计时间范围">
              \${[["today","今天"],["yesterday","昨天"],["7d","近 7 天"],["30d","近 30 天"],["all","90 天全量"]].map(([k, lbl]) =>
                \`<button type="button" data-range="\${k}" aria-pressed="\${state.range === k}">\${lbl}</button>\`
              ).join("")}
            </div>
            <button type="button" id="export-btn" class="btn">导出 JSON</button>
            <button type="button" id="logout-btn" class="btn">退出</button>
          </div>
        </header>

        <main>
          \${state.error ? \`<div class="banner-err" role="alert"><span>⚠️ \${esc(state.error)}</span><button type="button" id="retry-btn" class="btn xs">重试</button></div>\` : ""}
          \${meta.truncated ? \`<div class="banner-warn" role="status">⚠️ 当前查询窗口事件已达 \${Number(meta.max_scan_rows).toLocaleString()} 行上限，早期明细已截断\${meta.installs_table ? "（设备首日与累计安装仍由 installs 表精准维护）" : "（建议尽快执行 installs 汇总表迁移）"}。</div>\` : ""}

          <div class="meta">
            <span>更新于 \${esc(updated)} · \${esc(cacheText)}</span>
            <span>时区 UTC\${d.tz_hours >= 0 ? "+" + d.tz_hours : d.tz_hours}</span>
            \${capText ? \`<span class="cap-badge \${capClass}">\${esc(capText)}</span>\` : ""}
            <span>保留 90 天 · 不含 IP 与卡片内容</span>
          </div>

          <section class="kpis" aria-label="核心指标">
            <div class="card">
              <div class="kpi-label">实时活跃（15 分钟）</div>
              <div class="kpi-val">\${s.active_15m}</div>
              <div class="kpi-sub">近 1 小时：\${s.active_1h} 台设备</div>
            </div>
            <div class="card">
              <div class="kpi-label">\${isTodayRange ? "今日活跃（DAU）" : \`\${esc(rangeLbl)}活跃设备\`}</div>
              <div class="kpi-val">\${isTodayRange ? s.dau_today : s.active_in_range}</div>
              <div class="kpi-sub">\${isTodayRange ? \`昨日 \${s.dau_yesterday}（\${dauDiffHtml}）\` : \`今日 DAU \${s.dau_today} · 昨日 \${s.dau_yesterday}\`}</div>
            </div>
            <div class="card">
              <div class="kpi-label">\${isTodayRange ? "今日新增设备" : \`\${esc(rangeLbl)}新增设备\`}</div>
              <div class="kpi-val" style="color:var(--green)">\${isTodayRange ? s.new_today : s.new_in_range}</div>
              <div class="kpi-sub">\${isTodayRange ? \`昨日新增 \${s.new_yesterday}（\${newDiffHtml}）\` : \`今日新增 \${s.new_today} · 昨日 \${s.new_yesterday}\`}</div>
            </div>
            <div class="card">
              <div class="kpi-label">次日留存 D1（完整 7 日）</div>
              <div class="kpi-val">\${d1Pct}</div>
              <div class="kpi-sub">D1 \${s.d1_retained_7d}/\${s.d1_cohort_7d} · D7 \${d7Pct} · 粘性 \${stickinessMau}</div>
            </div>
            <div class="card">
              <div class="kpi-label">深度复习（\${esc(rangeLbl)}）</div>
              <div class="kpi-val">\${s.reviews_in_range}</div>
              <div class="kpi-sub">\${s.reviewers_in_range} 台完成复习（渗透率 \${reviewRate}）</div>
            </div>
            <div class="card">
              <div class="kpi-label">90 天累计安装</div>
              <div class="kpi-val">\${s.total_installs}</div>
              <div class="kpi-sub">7 日 \${s.wau_7d} / 30 日 \${s.mau_30d}</div>
            </div>
          </section>

          <div class="row-2">
            <section class="card">
              <h2>
                <span>近 \${d.trend_days} 天活跃趋势</span>
                <span class="legend">
                  <span class="leg-item"><span class="leg-dot" style="background:var(--green)"></span>新增</span>
                  <span class="leg-item"><span class="leg-dot" style="background:var(--accent)"></span>回访</span>
                </span>
              </h2>
              \${renderTrend(d.daily, d.today_start, d.trend_days, d.tz_hours)}
            </section>
            <section id="hourly-card" class="card"></section>
          </div>

          <div class="row-2">
            <section class="card">
              <h2>
                <span>周增长核算（Quick Ratio）</span>
                <span class="kpi-sub">按自然周（周一至周日）</span>
              </h2>
              \${renderWeeklyGrowth(d.growth_weekly, d.range)}
            </section>
            <section class="card">
              <h2>
                <span>国内 vs 海外留存对照</span>
                <span class="kpi-sub">完整 7 日队列 · 实时识别流失区域</span>
              </h2>
              \${renderRegionalRetention(d.regional_retention, rangeLbl)}
            </section>
          </div>

          <div class="row-2">
            <section class="card">
              <h2>
                <span>新客激活漏斗（近 \${(d.funnel && d.funnel.window_days) || 14} 天）</span>
                <span class="kpi-sub">按独立新客设备追踪</span>
              </h2>
              \${renderFunnel(d.funnel)}
            </section>
            <section class="card">
              <h2>
                <span>复习单次刷卡量分布</span>
                <span class="kpi-sub">\${esc(rangeLbl)} · 共 \${s.reviews_in_range} 次会话</span>
              </h2>
              \${renderBars(sortedBuckets, (x) => x.bucket + " 张", "sessions", (x) => x.installs + " 人", "green")}
            </section>
          </div>

          <section id="features-card" class="card" style="margin-top:12px;">
            <h2>
              <span>功能热度排行 <span id="features-sub" class="kpi-sub"></span></span>
              <span class="card-tools">
                <input id="feat-search" class="mini-input" type="search" placeholder="筛选功能名..." aria-label="筛选功能名" value="\${esc(state.featureQuery)}" />
                <span class="seg" role="group" aria-label="功能排序维度">
                  <button type="button" data-fsort="installs" aria-pressed="\${state.featureSort === "installs"}">按人数</button>
                  <button type="button" data-fsort="uses" aria-pressed="\${state.featureSort === "uses"}">按次数</button>
                </span>
                <button type="button" id="toggle-zero-feat" class="btn xs">含 0 次</button>
                <button type="button" id="toggle-feat-expand" class="btn xs">展开全部</button>
              </span>
            </h2>
            <div id="features-list"></div>
          </section>

          <div class="row-2">
            <section id="countries-card" class="card"></section>
            <section id="versions-card" class="card"></section>
          </div>

          <div class="row-2">
            <section class="card">
              <h2><span>操作系统 & Anki 本体版本</span><span class="kpi-sub">按设备最新状态去重</span></h2>
              <div class="sub-h first"><span>操作系统</span><span>\${activeDenom} 台</span></div>
              \${renderBars(d.oses, (x) => fmtOs(x.os), "installs", null, "", activeDenom)}
              <div class="sub-h"><span>Anki 本体版本</span><span>\${activeDenom} 台</span></div>
              \${renderBars(d.anki_versions, (x) => fmtAnkiVersion(x.anki_version), "installs", null, "", activeDenom)}
            </section>
            <section class="card">
              <h2><span>界面语言 & 时区偏移</span><span class="kpi-sub">按设备最新状态去重</span></h2>
              <div class="sub-h first"><span>界面语言</span><span>\${activeDenom} 台</span></div>
              \${renderBars(d.locales, (x) => fmtLocale(x.locale), "installs", null, "", activeDenom)}
              <div class="sub-h"><span>时区偏移</span><span>\${activeDenom} 台</span></div>
              \${renderBars(d.timezones, (x) => fmtTz(x.tz_offset), "installs", null, "", activeDenom)}
            </section>
          </div>

          <div class="row-2">
            <section id="accent-card" class="card"></section>
            <section class="card">
              <h2><span>插画开关 & 界面偏好</span><span class="kpi-sub">按设备最新偏好去重</span></h2>
              <div class="sub-h first"><span>插画开关</span><span>\${appCounts.illustrations || 0} 台</span></div>
              \${renderIllustrations(d.appearance && d.appearance.illustrations)}
              <div class="sub-h"><span>明暗模式</span><span>\${appCounts.theme || 0} 台</span></div>
              \${renderBars((d.appearance && d.appearance.themes) || [], (x) => THEME_NAMES[x.theme] || x.theme)}
              <div class="sub-h"><span>复习控制栏位置</span><span>\${appCounts.dock || 0} 台</span></div>
              \${renderBars((d.appearance && d.appearance.dock_positions) || [], (x) => DOCK_NAMES[x.position] || x.position)}
              <div class="sub-h"><span>答题按键模式（v1.9.2+）</span><span>\${appCounts.answer_mode || 0} 台</span></div>
              \${renderBars((d.appearance && d.appearance.answer_modes) || [], (x) => ANSWER_MODE_NAMES[x.mode] || x.mode)}
            </section>
          </div>

          <section id="recent-card" class="card" style="margin-top:12px;">
            <h2>
              <span id="recent-heading">上报明细 <span id="recent-count" class="kpi-sub"></span></span>
              <span class="card-tools">
                <input id="recent-search" class="mini-input" type="search" placeholder="搜索设备/版本/地区/功能..." aria-label="搜索上报明细" value="\${esc(state.recentQuery)}" />
                <button type="button" id="toggle-only-new" class="btn xs \${state.recentOnlyNew ? "active-toggle" : ""}" aria-pressed="\${state.recentOnlyNew}">仅看新客</button>
                <span class="seg" role="group" aria-label="事件类型筛选">
                  \${[["all","全部"],["app_open","启动"],["daily_active","日活"],["review_session","复习"],["feature_use","功能"]].map(([k, lbl]) =>
                    \`<button type="button" data-ev="\${k}" aria-pressed="\${state.recentFilter === k}">\${lbl}</button>\`
                  ).join("")}
                </span>
              </span>
            </h2>
            <div id="recent-chips"></div>
            <div class="table-scroll" tabindex="0" role="region" aria-labelledby="recent-heading">
              <table>
                <thead>
                  <tr>
                    <th scope="col">时间</th>
                    <th scope="col">设备</th>
                    <th scope="col">事件</th>
                    <th scope="col">插件版本</th>
                    <th scope="col">系统 / Anki</th>
                    <th scope="col">语言</th>
                    <th scope="col">地区 / 时区</th>
                    <th scope="col">机房</th>
                    <th scope="col">附加</th>
                  </tr>
                </thead>
                <tbody id="recent-tbody"></tbody>
              </table>
            </div>
            <div id="recent-pager" class="pager"></div>
          </section>
        </main>\`;

      renderHourlyCard();
      renderFeaturesCard();
      renderCountriesCard();
      renderVersionsCard();
      renderAccentCard();
      renderRecentBody();

      document.querySelectorAll("[data-range]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.getAttribute("data-range");
          if (!next || next === state.range) return;
          state.range = next;
          state.recentPage = 1;
          loadStats();
        });
      });

      const featSearch = document.getElementById("feat-search");
      if (featSearch) {
        featSearch.addEventListener("input", () => {
          state.featureQuery = featSearch.value;
          renderFeaturesCard();
        });
      }
      document.querySelectorAll("[data-fsort]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.featureSort = btn.getAttribute("data-fsort") || "installs";
          renderFeaturesCard();
        });
      });
      const toggleZeroBtn = document.getElementById("toggle-zero-feat");
      if (toggleZeroBtn) {
        toggleZeroBtn.addEventListener("click", () => {
          state.showZeroFeatures = !state.showZeroFeatures;
          renderFeaturesCard();
        });
      }
      const toggleFeatExpand = document.getElementById("toggle-feat-expand");
      if (toggleFeatExpand) {
        toggleFeatExpand.addEventListener("click", () => {
          state.featureExpanded = !state.featureExpanded;
          renderFeaturesCard();
        });
      }

      const recentSearch = document.getElementById("recent-search");
      if (recentSearch) {
        recentSearch.addEventListener("input", () => {
          state.recentQuery = recentSearch.value;
          state.recentPage = 1;
          renderRecentBody();
        });
      }
      const onlyNewBtn = document.getElementById("toggle-only-new");
      if (onlyNewBtn) {
        onlyNewBtn.addEventListener("click", () => {
          state.recentOnlyNew = !state.recentOnlyNew;
          onlyNewBtn.classList.toggle("active-toggle", state.recentOnlyNew);
          onlyNewBtn.setAttribute("aria-pressed", String(state.recentOnlyNew));
          state.recentPage = 1;
          renderRecentBody();
        });
      }
      document.querySelectorAll("[data-ev]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.recentFilter = btn.getAttribute("data-ev") || "all";
          document.querySelectorAll("[data-ev]").forEach((b) => {
            b.setAttribute("aria-pressed", String(b.getAttribute("data-ev") === state.recentFilter));
          });
          state.recentPage = 1;
          renderRecentBody();
        });
      });

      const retryBtn = document.getElementById("retry-btn");
      if (retryBtn) retryBtn.addEventListener("click", () => loadStats());
      document.getElementById("export-btn").addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "anki-studio-stats-" + formatDayKey(d.generated_at, d.tz_hours) + ".json";
        a.click();
        URL.revokeObjectURL(a.href);
      });
      document.getElementById("logout-btn").addEventListener("click", () => {
        localStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem(STORAGE_KEY);
        state.token = "";
        state.data = null;
        renderAuth();
      });
    }

    function setLoadingIndicator(busy) {
      state.loading = busy;
      const dot = document.querySelector(".dot");
      if (dot) dot.classList.toggle("busy", busy);
      const topSeg = document.querySelector(".topbar .seg");
      if (topSeg) topSeg.classList.toggle("busy", busy);
    }

    async function loadStats() {
      if (!state.token) { renderAuth(); return; }
      if (state.abortCtrl) {
        try { state.abortCtrl.abort(); } catch {}
      }
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      state.abortCtrl = ctrl;
      const mySeq = ++state.reqSeq;
      setLoadingIndicator(true);
      try {
        const tz = Math.round(-new Date().getTimezoneOffset() / 60);
        const params = new URLSearchParams({ range: state.range, tz: String(tz) });
        if (state.excludedIds.length) params.set("exclude", state.excludedIds.join(","));
        const res = await fetch("/v1/stats?" + params.toString(), {
          headers: { Authorization: "Bearer " + state.token },
          signal: ctrl ? ctrl.signal : undefined,
        });
        if (mySeq !== state.reqSeq) return;
        if (res.status === 401) {
          localStorage.removeItem(STORAGE_KEY);
          sessionStorage.removeItem(STORAGE_KEY);
          state.token = "";
          state.data = null;
          state.error = "密钥错误，请重新输入";
          setLoadingIndicator(false);
          renderAuth();
          return;
        }
        const rawText = await res.text();
        if (mySeq !== state.reqSeq) return;
        let payload = null;
        try {
          payload = JSON.parse(rawText);
        } catch {
          state.error = "服务端暂时繁忙（HTTP " + res.status + "），请稍后点击重试";
          setLoadingIndicator(false);
          if (state.data) renderDashboard();
          else renderAuth();
          return;
        }
        if (!res.ok) {
          state.error = (payload && (payload.message || payload.error)) || ("请求失败: HTTP " + res.status);
          setLoadingIndicator(false);
          if (state.data) renderDashboard();
          else renderAuth();
          return;
        }
        state.error = "";
        state.data = payload;
        state.loading = false;
        renderDashboard();
      } catch (err) {
        if (mySeq !== state.reqSeq) return;
        if (err && err.name === "AbortError") return;
        state.error = "网络请求失败：" + (err && err.message ? err.message : String(err));
        setLoadingIndicator(false);
        if (state.data) renderDashboard();
        else renderAuth();
      }
    }

    if (state.token) loadStats();
    else renderAuth();
  </script>
</body>
</html>`;

function buildInstallUpsertRows(rows, country) {
  const byId = new Map();
  for (const row of rows) {
    let cur = byId.get(row.install_id);
    const prefObj = extractPrefObject(row.props);
    const prefJson = prefObj ? JSON.stringify(prefObj) : null;
    if (!cur) {
      cur = {
        install_id: row.install_id,
        first_ts: row.ts,
        last_ts: row.ts,
        version: row.version || "",
        os: row.os || "",
        anki_version: row.anki_version || "",
        locale: row.locale || "",
        tz_offset: row.tz_offset,
        country: country || "",
        props: prefJson,
      };
      byId.set(row.install_id, cur);
    } else {
      if (row.ts < cur.first_ts) cur.first_ts = row.ts;
      if (row.ts >= cur.last_ts) {
        cur.last_ts = row.ts;
        if (row.version) cur.version = row.version;
        if (row.os) cur.os = row.os;
        if (row.anki_version) cur.anki_version = row.anki_version;
        if (row.locale) cur.locale = row.locale;
        if (row.tz_offset !== null && row.tz_offset !== undefined) cur.tz_offset = row.tz_offset;
        if (country) cur.country = country;
        if (prefJson) cur.props = prefJson;
      } else if (!cur.props && prefJson) {
        cur.props = prefJson;
      }
    }
  }
  return Array.from(byId.values());
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

    if (request.method === "GET" && (url.pathname === "/dashboard" || url.pathname === "/dashboard/")) {
      return new Response(DASHBOARD_HTML, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...DASHBOARD_SECURITY_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/v1/stats") {
      return handleStats(request, env, url);
    }

    if (request.method !== "POST" || url.pathname !== "/v1/events") {
      return json({ error: "not found" }, 404);
    }

    // UA allowlist: reject anything that is not the add-on client before we
    // parse the body or open a D1 batch. See LEGIT_UA_PREFIX above.
    const ua = request.headers.get("user-agent") || "";
    if (
      !ua.startsWith(LEGIT_UA_PREFIX) ||
      ua.length <= LEGIT_UA_PREFIX.length ||
      ua.length > MAX_UA_LENGTH
    ) {
      return json({ error: "forbidden" }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid json" }, 400);
    }
    const serverNow = Math.trunc(Date.now() / 1000);
    const incoming = Array.isArray(body && body.events) ? body.events.slice(0, MAX_EVENTS) : [];
    const rows = incoming.map((ev) => sanitize(ev, serverNow)).filter(Boolean);
    if (!rows.length) return json({ ok: true, stored: 0 });

    const cf = request.cf || {};
    const country = cf.country ? String(cf.country).slice(0, 2).toUpperCase() : "";
    const colo = cf.colo ? String(cf.colo).slice(0, 3).toUpperCase() : "";
    const insertStmt = env.DB.prepare(
      "INSERT INTO events (ts, install_id, event, version, os, anki_version, locale, tz_offset, country, colo, props) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    const insertStmts = rows.map((row) =>
      insertStmt.bind(
        row.ts,
        row.install_id,
        row.event,
        row.version,
        row.os,
        row.anki_version,
        row.locale,
        row.tz_offset,
        country,
        colo,
        row.props
      )
    );

    const installRows = buildInstallUpsertRows(rows, country);
    const upsertStmt = env.DB.prepare(
      `INSERT INTO installs (install_id, first_ts, last_ts, version, os, anki_version, locale, tz_offset, country, props)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(install_id) DO UPDATE SET
         first_ts = MIN(installs.first_ts, excluded.first_ts),
         last_ts = MAX(installs.last_ts, excluded.last_ts),
         version = CASE WHEN excluded.last_ts >= installs.last_ts AND excluded.version != '' THEN excluded.version ELSE installs.version END,
         os = CASE WHEN excluded.last_ts >= installs.last_ts AND excluded.os != '' THEN excluded.os ELSE installs.os END,
         anki_version = CASE WHEN excluded.last_ts >= installs.last_ts AND excluded.anki_version != '' THEN excluded.anki_version ELSE installs.anki_version END,
         locale = CASE WHEN excluded.last_ts >= installs.last_ts AND excluded.locale != '' THEN excluded.locale ELSE installs.locale END,
         tz_offset = CASE WHEN excluded.last_ts >= installs.last_ts AND excluded.tz_offset IS NOT NULL THEN excluded.tz_offset ELSE installs.tz_offset END,
         country = CASE WHEN excluded.last_ts >= installs.last_ts AND excluded.country != '' THEN excluded.country ELSE installs.country END,
         props = CASE WHEN excluded.props IS NOT NULL AND excluded.last_ts >= installs.last_ts THEN excluded.props ELSE COALESCE(installs.props, excluded.props) END`
    );
    const upsertStmts = installRows.map((inst) =>
      upsertStmt.bind(
        inst.install_id,
        inst.first_ts,
        inst.last_ts,
        inst.version,
        inst.os,
        inst.anki_version,
        inst.locale,
        inst.tz_offset,
        inst.country,
        inst.props
      )
    );

    try {
      await env.DB.batch([...insertStmts, ...upsertStmts]);
    } catch (err) {
      if (!isMissingInstallsTableError(err)) throw err;
      await env.DB.batch(insertStmts);
    }
    return json({ ok: true, stored: rows.length });
  },

  async scheduled(_event, env) {
    const cutoff = Math.trunc(Date.now() / 1000) - RETENTION_DAYS * 86400;
    await env.DB.prepare("DELETE FROM events WHERE ts < ?").bind(cutoff).run();
    try {
      await env.DB.prepare("DELETE FROM installs WHERE last_ts < ?").bind(cutoff).run();
    } catch (err) {
      if (!isMissingInstallsTableError(err)) throw err;
    }
  },
};
