export const CUSTOMIZATION_CATEGORIES = [
  { key: 'rules', label: 'Rules', color: '#38bdf8' },
  { key: 'skills', label: 'Skills', color: '#34d399' },
  { key: 'subagents', label: 'Subagents', color: '#a78bfa' },
  { key: 'workflows', label: 'Workflows', color: '#fbbf24' },
  { key: 'plugins', label: 'Plugins', color: '#fb7185' },
  { key: 'mcp_tools', label: 'MCP Tools', color: '#22d3ee' },
];

export const WINDOW_CATEGORIES = [
  { key: 'conversation', label: 'Conversation', color: '#60a5fa' },
  { key: 'overhead', label: 'Overhead', color: '#94a3b8' },
  { key: 'customizations', label: 'Customizations', color: '#34d399' },
  { key: 'checkpoints', label: 'Checkpoints', color: '#f59e0b' },
  { key: 'free_space', label: 'Free Space', color: '#1e293b' },
];

export const SAMPLE_CONTEXT_OUTPUT = `Context Usage — Gemini Carbon (Medium)
Total Window: 1,000,000 tokens (118.4k used / 881.6k free)

Window Breakdown
  Overhead (System & Built-in Tools):   18,200 tokens (1.8%)
  Conversation (Prompts & Replies):     76,450 tokens (7.6%)
  Checkpoints (Compacted History):       8,100 tokens (0.8%)
  Customizations:                       15,650 tokens (1.6%)
  Free Space:                          881,600 tokens (88.2%)

Customizations Detail
  Rules:       3.2k tokens
  Skills:      4.1k tokens
  Subagents:   1.8k tokens
  Workflows:     950 tokens
  Plugins:     1.1k tokens
  MCP Tools:   4.5k tokens`;

const ALIAS_PATTERNS = {
  rules: [/^rules?$/i, /workspace\s+rules?/i, /global\s+rules?/i, /\brules\b/i],
  skills: [/^skills?$/i, /agent\s+skills?/i, /\bskills\b/i],
  subagents: [/^sub[_\s-]?agents?$/i, /custom\s+agents?/i, /\bsub[_\s-]?agents?\b/i],
  workflows: [/^workflows?$/i, /\bworkflows?\b/i],
  plugins: [/^plugins?$/i, /\bplugins?\b/i],
  mcp_tools: [/^mcp(?:[_\s-]+tools?|[_\s-]+servers?)?$/i, /(?:^|[^a-z])mcp(?:[^a-z]|$)/i],
};

const WINDOW_PATTERNS = {
  conversation: /\bconversation\b|\bmessages?\b|\bhistory\b/i,
  overhead: /\boverhead\b|\bsystem\s+prompt\b|\bbuilt-?in\s+tools?\b/i,
  customizations: /\bcustomizations?\b/i,
  checkpoints: /\bcheckpoints?\b|\bcompacted\b/i,
  free_space: /\bfree\s+space\b|\bavailable\b|\bremaining\b/i,
};

export function parseTokenValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw) : null;

  const str = String(raw).trim().toLowerCase().replace(/,/g, '');
  const match = str.match(/^(\d+(?:\.\d+)?)\s*([km])?\b/);
  if (!match) return null;

  let val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val)) return null;
  const suffix = match[2];
  if (suffix === 'k') val *= 1000;
  else if (suffix === 'm') val *= 1000000;
  return Math.round(val);
}

function extractTokensFromLine(line) {
  // Prefer explicit numbers followed by "tokens" or "tok"
  const explicit = line.match(/(\d[\d,]*(?:\.\d+)?\s*[km]?)\s*(?:tokens?|tok)\b/i);
  if (explicit) return parseTokenValue(explicit[1]);

  // Otherwise take the last numeric value that isn't followed by "%"
  const candidates = [...line.matchAll(/(\d[\d,]*(?:\.\d+)?\s*[km]?)(?!\s*%)/gi)];
  for (let i = candidates.length - 1; i >= 0; i--) {
    const token = candidates[i][1];
    const parsed = parseTokenValue(token);
    if (parsed !== null && parsed >= 0) return parsed;
  }
  return null;
}

function parseJsonObject(obj) {
  const custom = { rules: 0, skills: 0, subagents: 0, workflows: 0, plugins: 0, mcp_tools: 0 };
  const win = { conversation: 0, overhead: 0, customizations: 0, checkpoints: 0, free_space: 0 };
  let totalCapacity = parseTokenValue(obj.total_window ?? obj.context_limit ?? obj.capacity ?? obj.max_tokens) || 0;

  const lookupSource = obj.customizations && typeof obj.customizations === 'object' ? obj.customizations : obj;
  for (const [k, v] of Object.entries(lookupSource)) {
    const parsedVal = parseTokenValue(v);
    if (parsedVal === null) continue;
    for (const [catKey, patterns] of Object.entries(ALIAS_PATTERNS)) {
      if (patterns.some((p) => p.test(k))) {
        custom[catKey] = parsedVal;
        break;
      }
    }
  }

  const winSource = obj.window && typeof obj.window === 'object' ? obj.window : obj;
  for (const [k, v] of Object.entries(winSource)) {
    const parsedVal = parseTokenValue(v);
    if (parsedVal === null) continue;
    for (const [catKey, pattern] of Object.entries(WINDOW_PATTERNS)) {
      if (pattern.test(k)) {
        win[catKey] = parsedVal;
        break;
      }
    }
  }

  return buildParsedResult(custom, win, totalCapacity);
}

function buildParsedResult(custom, win, explicitCapacity) {
  const customizationItems = CUSTOMIZATION_CATEGORIES.map((c) => ({
    ...c,
    tokens: Math.max(0, Math.round(custom[c.key] || 0)),
  }));

  const customizationTotal = customizationItems.reduce((sum, item) => sum + item.tokens, 0);
  const rulesTokens = customizationItems.find((i) => i.key === 'rules')?.tokens || 0;
  const sharedPoolTokens = customizationItems
    .filter((i) => i.key !== 'rules' && i.key !== 'plugins')
    .reduce((sum, item) => sum + item.tokens, 0);

  if (win.customizations === 0 && customizationTotal > 0) {
    win.customizations = customizationTotal;
  }

  const windowItems = WINDOW_CATEGORIES.map((c) => ({
    ...c,
    tokens: Math.max(0, Math.round(win[c.key] || 0)),
  }));

  const windowSum = windowItems.reduce((sum, item) => sum + item.tokens, 0);
  const usedWindowTokens = windowItems
    .filter((i) => i.key !== 'free_space')
    .reduce((sum, item) => sum + item.tokens, 0);
  const totalCapacity = Math.max(explicitCapacity || 0, windowSum);

  const hasData = customizationTotal > 0 || usedWindowTokens > 0;

  return {
    hasData,
    format: hasData ? 'parsed' : 'empty',
    customizationItems,
    customizationTotal,
    rulesTokens,
    rulesBudget: 20000,
    sharedPoolTokens,
    sharedPoolBudget: 20000,
    windowItems,
    usedWindowTokens,
    totalCapacity,
  };
}

export function parseContextOutput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) {
    return buildParsedResult({}, {}, 0);
  }

  // Try JSON first
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text);
      if (obj && typeof obj === 'object') {
        return parseJsonObject(obj);
      }
    } catch {
      // Fall through to text parser
    }
  }

  const custom = { rules: 0, skills: 0, subagents: 0, workflows: 0, plugins: 0, mcp_tools: 0 };
  const win = { conversation: 0, overhead: 0, customizations: 0, checkpoints: 0, free_space: 0 };
  let totalCapacity = 0;

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    // Strip box-drawing & markdown table pipes cleanly
    const line = rawLine.replace(/[│┃|•*`]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line || /^[-=─━+]+$/.test(line)) continue;

    // Detect total window capacity line
    const totalMatch = line.match(/(?:total\s+window|context\s+(?:window|limit)|max\s+tokens)\s*[:=-]?\s*(\d[\d,]*(?:\.\d+)?\s*[km]?)/i);
    if (totalMatch) {
      const cap = parseTokenValue(totalMatch[1]);
      if (cap && cap > totalCapacity) totalCapacity = cap;
      continue;
    }

    const tokens = extractTokensFromLine(line);
    if (tokens === null) continue;

    let matchedCustom = false;
    for (const [catKey, patterns] of Object.entries(ALIAS_PATTERNS)) {
      if (patterns.some((p) => p.test(line))) {
        custom[catKey] = Math.max(custom[catKey], tokens);
        matchedCustom = true;
        break;
      }
    }
    if (matchedCustom) continue;

    for (const [catKey, pattern] of Object.entries(WINDOW_PATTERNS)) {
      if (pattern.test(line)) {
        win[catKey] = Math.max(win[catKey], tokens);
        break;
      }
    }
  }

  return buildParsedResult(custom, win, totalCapacity);
}
