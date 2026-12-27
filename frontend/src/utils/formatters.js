export function formatCountdown(isoString, nowMs = Date.now(), idleLabel = 'Idle') {
  if (!isoString) return idleLabel;
  const targetMs = Date.parse(isoString);
  if (Number.isNaN(targetMs)) return idleLabel;

  const totalSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (totalSec === 0) return '00:00';

  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');

  if (days > 0) return `${days}d ${hours}h ${pad(mins)}m`;
  if (hours > 0) return `${hours}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatHoursCompact(hours, lang = 'vi') {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) {
    return lang === 'vi' ? 'Chưa đáng kể' : 'Negligible';
  }
  if (hours <= 0) return '0m';
  if (hours >= 48) {
    const d = Math.floor(hours / 24);
    const h = Math.round(hours % 24);
    return `${d}d ${h}h`;
  }
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function getStatusClasses(status) {
  if (status === 'critical') {
    return {
      text: 'text-rose-400',
      bar: 'bg-rose-500',
      bg: 'bg-rose-500/15',
      border: 'border-rose-500/30',
      dot: 'bg-rose-400',
      hex: '#f43f5e',
    };
  }
  if (status === 'warning') {
    return {
      text: 'text-amber-400',
      bar: 'bg-amber-400',
      bg: 'bg-amber-500/15',
      border: 'border-amber-500/30',
      dot: 'bg-amber-400',
      hex: '#fbbf24',
    };
  }
  return {
    text: 'text-emerald-400',
    bar: 'bg-emerald-500',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    dot: 'bg-emerald-400',
    hex: '#10b981',
  };
}

export function formatTimeShort(isoString, lang = 'vi') {
  if (!isoString) return '--';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatAxisTick(unixSec, range = '24h', lang = 'vi') {
  const d = new Date(unixSec * 1000);
  if (range === '7d') {
    return d.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    });
  }
  return d.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatNumber(n) {
  const num = Number(n || 0);
  return num.toLocaleString('en-US');
}
