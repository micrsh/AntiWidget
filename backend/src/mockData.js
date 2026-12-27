export function buildMockNormalized(nowMs = Date.now()) {
  const g5Reset = new Date(nowMs + (3 * 3600 + 22 * 60) * 1000).toISOString();
  const gwReset = new Date(nowMs + (1 * 86400 + 18 * 3600 + 40 * 60) * 1000).toISOString();
  const c5Reset = new Date(nowMs + (2 * 3600 + 15 * 60) * 1000).toISOString();
  const cwReset = new Date(nowMs + (4 * 86400 + 9 * 3600) * 1000).toISOString();

  return {
    description:
      'Demo mock dataset modeling Antigravity 5-hour and weekly quota pools for testing alerts, trends, and widgets.',
    groups: [
      {
        id: 'gemini',
        name: 'Gemini Models',
        description:
          'Models within this group: Gemini Neon, Gemini Carbon, Gemini Helium, Gemini Hydrogen, Orchestrator (Neon), Orchestrator (Carbon)',
        member_models: [
          'Gemini Neon',
          'Gemini Carbon',
          'Gemini Helium',
          'Gemini Hydrogen',
          'Orchestrator (Neon)',
          'Orchestrator (Carbon)',
        ],
        buckets: [
          {
            id: 'gemini-5h',
            name: 'Five Hour Limit Remaining',
            description: 'Simulated active 5-hour usage window.',
            window: '5h',
            remaining_pct: 42.5,
            used_pct: 57.5,
            reset_at: g5Reset,
            active: true,
          },
          {
            id: 'gemini-weekly',
            name: 'Weekly Limit Remaining',
            description: 'Simulated weekly pool usage.',
            window: 'weekly',
            remaining_pct: 68.4,
            used_pct: 31.6,
            reset_at: gwReset,
            active: true,
          },
        ],
      },
      {
        id: 'claude_gpt',
        name: 'Claude and GPT models',
        description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
        member_models: ['Claude Opus 5.5', 'Claude Sonnet 5.5'],
        buckets: [
          {
            id: '3p-5h',
            name: 'Five Hour Limit Remaining',
            description: 'Simulated near-critical third-party 5-hour usage.',
            window: '5h',
            remaining_pct: 17.8,
            used_pct: 82.2,
            reset_at: c5Reset,
            active: true,
          },
          {
            id: '3p-weekly',
            name: 'Weekly Limit Remaining',
            description: 'Simulated weekly third-party usage.',
            window: 'weekly',
            remaining_pct: 79.2,
            used_pct: 20.8,
            reset_at: cwReset,
            active: true,
          },
        ],
      },
    ],
  };
}

export function buildMockHistoryPoints(range = '24h', nowMs = Date.now()) {
  const nowUnix = Math.floor(nowMs / 1000);
  const is7d = range === '7d';
  const totalSeconds = is7d ? 7 * 86400 : 24 * 3600;
  const stepSeconds = is7d ? 3600 * 3 : 15 * 60; // 56 pts for 7d, 96 pts for 24h
  const steps = Math.floor(totalSeconds / stepSeconds);

  const points = [];

  for (let i = 0; i <= steps; i++) {
    const tSec = nowUnix - (steps - i) * stepSeconds;
    const progress = i / steps;

    // Gemini 5h: two realistic cycles with a reset jump at ~78% of timeline
    const g5CyclePos = (progress * 3.15) % 1;
    const g5Rem = Math.round(Math.max(4, Math.min(100, 100 - g5CyclePos * 74)) * 10) / 10;
    // Anchor final point cleanly to match mock current payload
    const g5Final = i === steps ? 42.5 : g5Rem;

    // Gemini Weekly: steady burn with slight weekend bump
    const gwRem = Math.round(Math.max(10, 96 - progress * 27.6 - Math.sin(progress * Math.PI * 3) * 1.4) * 10) / 10;
    const gwFinal = i === steps ? 68.4 : gwRem;

    // Claude/GPT 5h: heavier burn dipping into critical zone
    const c5CyclePos = (progress * 2.4 + 0.15) % 1;
    const c5Rem = Math.round(Math.max(6, Math.min(100, 100 - c5CyclePos * 88)) * 10) / 10;
    const c5Final = i === steps ? 17.8 : c5Rem;

    // Claude/GPT Weekly: slow burn
    const cwRem = Math.round(Math.max(20, 98 - progress * 18.8) * 10) / 10;
    const cwFinal = i === steps ? 79.2 : cwRem;

    const defs = [
      ['gemini-5h', 'gemini', 'Gemini Models', '5h', g5Final],
      ['gemini-weekly', 'gemini', 'Gemini Models', 'weekly', gwFinal],
      ['3p-5h', 'claude_gpt', 'Claude and GPT models', '5h', c5Final],
      ['3p-weekly', 'claude_gpt', 'Claude and GPT models', 'weekly', cwFinal],
    ];

    for (const [bucketId, groupId, groupName, win, rem] of defs) {
      points.push({
        fetched_unix: tSec,
        bucket_id: bucketId,
        group_id: groupId,
        group_name: groupName,
        window: win,
        remaining_pct: rem,
        used_pct: Math.round((100 - rem) * 10) / 10,
        reset_at: null,
      });
    }
  }

  return points;
}
