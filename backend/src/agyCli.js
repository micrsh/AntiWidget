import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const FALLBACK_MODELS = {
  gemini: [
    'Gemini Neon',
    'Gemini Carbon',
    'Gemini Helium',
    'Gemini Hydrogen',
    'Orchestrator (Neon)',
    'Orchestrator (Carbon)',
  ],
  claude_gpt: ['Claude Opus 5.5', 'Claude Sonnet 5.5'],
};

export function normalizeGroupId(rawName = '') {
  const s = String(rawName).trim();
  if (/gemini/i.test(s)) return 'gemini';
  if (/claude|gpt|3p|third[\s-]?party/i.test(s)) return 'claude_gpt';
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'other';
}

export function normalizeWindow(rawWindow = '', rawName = '') {
  const combined = `${rawWindow} ${rawName}`.toLowerCase();
  if (combined.includes('5h') || combined.includes('5-hour') || combined.includes('five hour') || combined.includes('5 hour')) {
    return '5h';
  }
  if (combined.includes('week')) {
    return 'weekly';
  }
  return String(rawWindow || rawName || 'unknown')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function extractMemberModels(description = '', groupId = '') {
  const match = String(description || '').match(/Models within this group:\s*(.+)/i);
  if (match && match[1]) {
    const parsed = match[1]
      .replace(/\.$/, '')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    if (parsed.length > 0) return parsed;
  }
  return FALLBACK_MODELS[groupId] ? [...FALLBACK_MODELS[groupId]] : [];
}

function clampPct(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
}

function normalizeResetAt(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

export function stripLeadingLogs(rawOutput = '') {
  const text = String(rawOutput || '');
  const idx = text.indexOf('{');
  if (idx === -1) {
    throw new Error('No JSON object found in agy output');
  }
  return text.slice(idx).trim();
}

function parseTsvResponse(responseText) {
  const lines = String(responseText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const groupMap = new Map();

  for (const line of lines) {
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const [groupName, limitName, pctText, resetRaw = ''] = parts;
    const pctMatch = String(pctText).match(/(\d+(?:\.\d+)?)\s*%/);
    if (!pctMatch) continue;

    const groupId = normalizeGroupId(groupName);
    const windowKey = normalizeWindow('', limitName);
    const remainingPct = clampPct(Number(pctMatch[1]));
    const usedPct = clampPct(100 - remainingPct);
    const resetAt = normalizeResetAt(resetRaw);

    if (!groupMap.has(groupId)) {
      groupMap.set(groupId, {
        id: groupId,
        name: groupName.trim(),
        description: '',
        member_models: extractMemberModels('', groupId),
        buckets: [],
      });
    }

    groupMap.get(groupId).buckets.push({
      id: `${groupId}-${windowKey}`,
      name: limitName.trim(),
      description: '',
      window: windowKey,
      remaining_pct: remainingPct,
      used_pct: usedPct,
      reset_at: resetAt,
      active: Boolean(resetAt),
    });
  }

  return Array.from(groupMap.values());
}

export function parseAgyUsageJson(rawOutput) {
  const jsonText = typeof rawOutput === 'string' ? stripLeadingLogs(rawOutput) : JSON.stringify(rawOutput);
  let payload;
  try {
    payload = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid JSON from agy CLI: ${err.message}`);
  }

  if (payload?.status === 'ERROR') {
    throw new Error(payload.error || payload.response || 'agy CLI returned ERROR status');
  }

  const description = payload?.command?.data?.description || '';
  const groups = [];

  // Format 1: Official agy 1.6.4 structure -> command.data.groups[]
  if (Array.isArray(payload?.command?.data?.groups) && payload.command.data.groups.length > 0) {
    for (const rawGroup of payload.command.data.groups) {
      const groupName = String(rawGroup.name || rawGroup.id || 'Model Group').trim();
      const groupId = normalizeGroupId(groupName);
      const memberModels = extractMemberModels(rawGroup.description, groupId);
      const buckets = [];

      for (const rawBucket of rawGroup.buckets || []) {
        const windowKey = normalizeWindow(rawBucket.window, rawBucket.name);
        const fraction =
          rawBucket.remaining_fraction !== undefined
            ? Number(rawBucket.remaining_fraction)
            : Number(rawBucket.remaining_pct ?? 0) / 100;
        const remainingPct = clampPct(fraction * 100);
        const usedPct = clampPct(100 - remainingPct);
        const resetAt = normalizeResetAt(rawBucket.reset_time || rawBucket.reset_at);

        buckets.push({
          id: rawBucket.id || `${groupId}-${windowKey}`,
          name: String(rawBucket.name || `${windowKey} Limit Remaining`).trim(),
          description: String(rawBucket.description || '').trim(),
          window: windowKey,
          remaining_pct: remainingPct,
          used_pct: usedPct,
          reset_at: resetAt,
          active: Boolean(resetAt),
        });
      }

      if (buckets.length > 0) {
        groups.push({
          id: groupId,
          name: groupName,
          description: String(rawGroup.description || '').trim(),
          member_models: memberModels,
          buckets,
        });
      }
    }
  }

  // Format 2: Legacy flat payload.buckets[]
  if (groups.length === 0 && Array.isArray(payload?.buckets) && payload.buckets.length > 0) {
    const groupMap = new Map();
    for (const rawBucket of payload.buckets) {
      const groupName = String(rawBucket.model_group || rawBucket.group_name || 'Model Group').trim();
      const groupId = normalizeGroupId(groupName);
      const windowKey = normalizeWindow(rawBucket.window, rawBucket.limit_name || rawBucket.name);
      const fraction =
        rawBucket.remaining_fraction !== undefined
          ? Number(rawBucket.remaining_fraction)
          : Number(rawBucket.remaining_pct ?? 0) / 100;
      const remainingPct = clampPct(fraction * 100);
      const usedPct = clampPct(100 - remainingPct);
      const resetAt = normalizeResetAt(rawBucket.reset_at || rawBucket.reset_time);

      if (!groupMap.has(groupId)) {
        groupMap.set(groupId, {
          id: groupId,
          name: groupName,
          description: '',
          member_models: extractMemberModels('', groupId),
          buckets: [],
        });
      }

      groupMap.get(groupId).buckets.push({
        id: rawBucket.id || `${groupId}-${windowKey}`,
        name: String(rawBucket.limit_name || rawBucket.name || `${windowKey} Limit Remaining`).trim(),
        description: String(rawBucket.description || '').trim(),
        window: windowKey,
        remaining_pct: remainingPct,
        used_pct: usedPct,
        reset_at: resetAt,
        active: Boolean(resetAt),
      });
    }
    groups.push(...groupMap.values());
  }

  // Format 3: TSV fallback inside payload.response
  if (groups.length === 0 && typeof payload?.response === 'string' && payload.response.includes('\t')) {
    groups.push(...parseTsvResponse(payload.response));
  }

  if (groups.length === 0) {
    throw new Error('Parsed agy usage JSON contained no quota groups or buckets');
  }

  return {
    description,
    groups,
  };
}

async function runCliCommand(bin, args, timeoutMs) {
  const { stdout, stderr } = await execFileAsync(bin, args, {
    timeout: timeoutMs,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  });
  return { stdout: stdout || '', stderr: stderr || '' };
}

function summarizeCliError(err) {
  const msg = String(err?.stderr || err?.message || err || 'Unknown CLI error').trim();
  const lines = msg
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const meaningful = lines.find((l) => /failed|error|not found|login|auth|enoent/i.test(l)) || lines[0] || 'CLI error';
  return meaningful.slice(0, 220);
}

export async function fetchAgyUsage({ agyBin = 'agy', timeoutMs = 15000 } = {}) {
  let primaryError = null;

  try {
    const { stdout } = await runCliCommand(agyBin, ['usage', '--json'], timeoutMs);
    const parsed = parseAgyUsageJson(stdout);
    return {
      ...parsed,
      command_used: `${agyBin} usage --json`,
    };
  } catch (err) {
    primaryError = summarizeCliError(err);
  }

  try {
    const { stdout } = await runCliCommand(agyBin, ['-p', '/usage', '--output-format', 'json'], timeoutMs);
    const parsed = parseAgyUsageJson(stdout);
    return {
      ...parsed,
      command_used: `${agyBin} -p "/usage" --output-format json`,
    };
  } catch (fallbackErr) {
    const fallbackError = summarizeCliError(fallbackErr);
    throw new Error(`agy usage failed (${primaryError}); fallback failed (${fallbackError})`);
  }
}
