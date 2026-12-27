import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAgyUsageJson } from '../src/agyCli.js';
import { buildCurrentPayload } from '../src/payload.js';
import { computeBucketForecast } from '../src/burnRate.js';
import { createApp } from '../src/index.js';
import { parseContextOutput, SAMPLE_CONTEXT_OUTPUT } from '../../frontend/src/utils/contextParser.js';

// Exact fixture captured from `agy usage --json` (v1.6.4)
const REAL_AGY_164_OUTPUT = JSON.stringify({
  conversation_id: '',
  status: 'SUCCESS',
  response:
    'Gemini Models\tWeekly Limit Remaining\t86%\t2026-12-28T05:49:19Z\nGemini Models\tFive Hour Limit Remaining\t99%\t2026-12-26T13:47:05Z\nClaude and GPT models\tWeekly Limit Remaining\t100%\t\nClaude and GPT models\tFive Hour Limit Remaining\t100%\t\n',
  duration_seconds: 0,
  num_turns: 0,
  usage: {
    input_tokens: 0,
    output_tokens: 0,
    thinking_tokens: 0,
    cache_read_tokens: 0,
    total_tokens: 0,
  },
  command: {
    name: 'usage',
    data: {
      description: 'Within each group, models share a weekly limit and a 5-hour limit.',
      groups: [
        {
          name: 'Gemini Models',
          description:
            'Models within this group: Gemini Neon, Gemini Carbon, Gemini Helium, Gemini Hydrogen, Orchestrator (Neon), Orchestrator (Carbon)',
          buckets: [
            {
              id: 'gemini-weekly',
              name: 'Weekly Limit Remaining',
              description: 'You have used some of your weekly limit.',
              window: 'weekly',
              remaining_fraction: 0.8570692539215088,
              reset_time: '2026-12-28T05:49:19Z',
            },
            {
              id: 'gemini-5h',
              name: 'Five Hour Limit Remaining',
              description: 'You have used some of your 5-hour limit.',
              window: '5h',
              remaining_fraction: 0.988569974899292,
              reset_time: '2026-12-26T13:47:05Z',
            },
          ],
        },
        {
          name: 'Claude and GPT models',
          description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
          buckets: [
            {
              id: '3p-weekly',
              name: 'Weekly Limit Remaining',
              window: 'weekly',
              remaining_fraction: 1,
            },
            {
              id: '3p-5h',
              name: 'Five Hour Limit Remaining',
              window: '5h',
              remaining_fraction: 1,
            },
          ],
        },
      ],
    },
  },
});

test('parseAgyUsageJson parses real agy 1.6.4 output with leading log noise', () => {
  const noisy = `I1226 15:00:00 server.go] notice\n${REAL_AGY_164_OUTPUT}`;
  const parsed = parseAgyUsageJson(noisy);
  assert.equal(parsed.groups.length, 2);

  const gemini = parsed.groups.find((g) => g.id === 'gemini');
  assert.ok(gemini);
  assert.equal(gemini.member_models.length, 6);
  assert.ok(gemini.member_models.includes('Gemini Neon'));

  const g5 = gemini.buckets.find((b) => b.window === '5h');
  const gw = gemini.buckets.find((b) => b.window === 'weekly');
  assert.equal(g5.remaining_pct, 98.9);
  assert.equal(gw.remaining_pct, 85.7);
  assert.equal(g5.active, true);

  const claude = parsed.groups.find((g) => g.id === 'claude_gpt');
  assert.ok(claude);
  const c5 = claude.buckets.find((b) => b.window === '5h');
  assert.equal(c5.remaining_pct, 100);
  assert.equal(c5.reset_at, null);
  assert.equal(c5.active, false);
});

test('parseAgyUsageJson parses legacy flat buckets format', () => {
  const legacy = JSON.stringify({
    status: 'SUCCESS',
    buckets: [
      {
        model_group: 'Gemini Models',
        limit_name: '5-Hour Limit',
        remaining_fraction: 0.42,
        reset_at: '2026-12-26T15:00:00Z',
      },
      {
        model_group: 'Claude and GPT',
        limit_name: 'Weekly Limit',
        remaining_fraction: 0.15,
        reset_at: '2026-12-29T00:00:00Z',
      },
    ],
  });
  const parsed = parseAgyUsageJson(legacy);
  assert.equal(parsed.groups.length, 2);
  assert.equal(parsed.groups[0].buckets[0].remaining_pct, 42);
  assert.equal(parsed.groups[1].buckets[0].remaining_pct, 15);
});

test('buildCurrentPayload computes flat widget keys and per-group threshold overrides', () => {
  const parsed = parseAgyUsageJson(REAL_AGY_164_OUTPUT);
  const nowMs = Date.parse('2026-12-26T08:47:05Z');
  const payload = buildCurrentPayload(
    parsed,
    {
      warning_threshold_pct: 50,
      critical_threshold_pct: 20,
      group_thresholds: {
        gemini: { warning_pct: 90, critical_pct: 50 },
      },
    },
    { nowMs, source: 'cli', isMock: false }
  );

  assert.equal(payload.gemini_5h_pct, 98.9);
  assert.equal(payload.gemini_5h_status, 'ok');
  assert.equal(payload.gemini_weekly_pct, 85.7);
  assert.equal(payload.gemini_weekly_status, 'warning'); // overridden warning threshold 90%
  assert.equal(payload.claude_gpt_5h_pct, 100);
  assert.equal(payload.claude_gpt_5h_reset_human, 'idle');
  assert.equal(payload.gemini_5h_reset_human, '5h 0m');
  assert.equal(payload.overall_status, 'warning');
});

test('computeBucketForecast ignores quota reset jumps and detects depletion risk', () => {
  const nowMs = Date.parse('2026-12-26T10:00:00Z');
  const nowUnix = Math.floor(nowMs / 1000);
  // Sequence: 50% -> 25% -> RESET JUMP to 100% -> 80% -> 60% over last 2 hours (20%/hr burn!)
  const points = [
    { fetched_unix: nowUnix - 4 * 3600, remaining_pct: 50 },
    { fetched_unix: nowUnix - 3 * 3600, remaining_pct: 25 },
    { fetched_unix: nowUnix - 2 * 3600, remaining_pct: 100 },
    { fetched_unix: nowUnix - 1 * 3600, remaining_pct: 80 },
    { fetched_unix: nowUnix, remaining_pct: 60 },
  ];

  const forecast = computeBucketForecast(
    points,
    {
      id: 'gemini-5h',
      group_id: 'gemini',
      group_name: 'Gemini Models',
      short_label: 'Gemini 5h',
      window: '5h',
      remaining_pct: 60,
      reset_at: new Date(nowMs + 4 * 3600 * 1000).toISOString(),
    },
    nowMs
  );

  assert.equal(forecast.reset_jumps_detected, 1);
  assert.equal(forecast.burn_rate_pct_per_hour, 20);
  assert.equal(forecast.eta_hours_to_zero, 3);
  assert.equal(forecast.will_exhaust_before_reset, true);
  assert.equal(forecast.safety_verdict, 'at_risk');
});

test('contextParser parses TUI text and JSON formats accurately', () => {
  const textParsed = parseContextOutput(SAMPLE_CONTEXT_OUTPUT);
  assert.equal(textParsed.hasData, true);
  assert.equal(textParsed.rulesTokens, 3200);
  assert.equal(textParsed.customizationTotal, 15650);
  assert.equal(textParsed.totalCapacity, 1000000);

  const jsonParsed = parseContextOutput(
    JSON.stringify({
      total_window: '200k',
      customizations: {
        rules: 1500,
        skills: '2.5k',
        subagents: 800,
        workflows: 300,
        plugins: 400,
        mcp_tools: 3000,
      },
    })
  );
  assert.equal(jsonParsed.hasData, true);
  assert.equal(jsonParsed.rulesTokens, 1500);
  assert.equal(jsonParsed.customizationTotal, 8500);
  assert.equal(jsonParsed.totalCapacity, 200000);
});

test('REST API endpoints work end-to-end with ephemeral SQLite DB', async () => {
  const { app, db, poller } = createApp({
    configOverrides: {
      dbPath: ':memory:',
      demoMockMode: false,
      pollIntervalMinutes: 60,
    },
    usageFetcher: async () => parseAgyUsageJson(REAL_AGY_164_OUTPUT),
  });

  await poller.refreshOnce({ reason: 'test' });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.status, 'ok');
    assert.equal(health.source, 'cli');
    assert.equal(health.snapshot_count, 1);

    const cur = await fetch(`${base}/api/usage/current`).then((r) => r.json());
    assert.equal(cur.gemini_5h_pct, 98.9);
    assert.equal(cur.gemini_weekly_pct, 85.7);
    assert.equal(cur.claude_gpt_5h_pct, 100);

    const hist = await fetch(`${base}/api/usage/history?range=24h`).then((r) => r.json());
    assert.equal(hist.range, '24h');
    assert.equal(hist.is_mock, false);
    assert.ok(hist.point_count >= 1);

    const models = await fetch(`${base}/api/models`).then((r) => r.json());
    assert.equal(models.groups.length, 2);

    // Invalid threshold rejected with 400
    const badPatch = await fetch(`${base}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ warning_threshold_pct: 20, critical_threshold_pct: 50 }),
    });
    assert.equal(badPatch.status, 400);

    // Valid patch persists and affects status immediately
    const goodPatch = await fetch(`${base}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        poll_interval_minutes: 10,
        warning_threshold_pct: 90,
        critical_threshold_pct: 30,
        demo_mock_mode: true,
      }),
    }).then((r) => r.json());
    assert.equal(goodPatch.poll_interval_minutes, 10);
    assert.equal(goodPatch.demo_mock_mode, true);

    const mockHist = await fetch(`${base}/api/usage/history?range=7d`).then((r) => r.json());
    assert.equal(mockHist.is_mock, true);
    assert.ok(mockHist.series.length > 10);

    const refreshed = await fetch(`${base}/api/usage/refresh`, { method: 'POST' }).then((r) => r.json());
    assert.equal(refreshed.source, 'mock');
  } finally {
    poller.stop();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
