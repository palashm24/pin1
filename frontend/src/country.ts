// Free, instant device-locale → ISO country code detection.
// No external APIs, no permissions. Falls back to IN if anything goes wrong.

const SUPPORTED = new Set([
  // T1
  'US','CA','GB','AU','NZ','JP','KR','SG','AE','SA','QA','KW','BH','OM',
  'IE','DE','FR','IT','ES','NL','CH','SE','NO','DK','FI','AT','BE','PT',
  'IS','LU','MT','CY','EE','LV','LT','SI','SK','GR','HR','IL','HK','TW',
  // T2
  'BR','MX','AR','CL','CO','PE','UY','TR','ZA','MY','TH','PH','VN','ID',
  'PL','CZ','HU','RO','BG','RS','RU','CN','KZ','UA','BY',
  // T3
  'IN','BD','PK','LK','NP','MM','KH','LA','NG','KE','EG','TZ','UG','GH','ET','MA','DZ',
]);

// Country code → flag emoji (regional indicator pairs)
export function flagEmoji(cc: string): string {
  if (!cc || cc.length !== 2) return '🌍';
  const A = 0x1F1E6, base = 'A'.charCodeAt(0);
  return String.fromCodePoint(...cc.toUpperCase().split('').map(c => A + (c.charCodeAt(0) - base)));
}

export function detectCountry(): string {
  try {
    // 1) Locale (e.g. 'en-US', 'hi-IN'). Works on web + Hermes.
    // @ts-ignore
    const locales: string[] = (Intl as any)?.DateTimeFormat?.()?.resolvedOptions?.()?.locale
      ? [(Intl as any).DateTimeFormat().resolvedOptions().locale]
      : (navigator?.languages as string[] | undefined) || [navigator?.language || ''];
    for (const loc of locales) {
      const parts = String(loc).replace('_', '-').split('-');
      const tail = parts[parts.length - 1]?.toUpperCase();
      if (tail && tail.length === 2 && SUPPORTED.has(tail)) return tail;
    }
    // 2) Timezone heuristic — Asia/Kolkata → IN, America/New_York → US, etc.
    const tz = (Intl as any)?.DateTimeFormat?.()?.resolvedOptions?.()?.timeZone || '';
    const TZ_MAP: Record<string, string> = {
      'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN',
      'Asia/Dhaka': 'BD', 'Asia/Karachi': 'PK', 'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP',
      'Asia/Jakarta': 'ID', 'Asia/Bangkok': 'TH', 'Asia/Singapore': 'SG', 'Asia/Manila': 'PH',
      'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK',
      'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA',
      'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR',
      'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL',
      'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI',
      'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU',
      'Australia/Sydney': 'AU', 'Pacific/Auckland': 'NZ',
      'America/New_York': 'US', 'America/Los_Angeles': 'US', 'America/Chicago': 'US',
      'America/Denver': 'US', 'America/Phoenix': 'US', 'America/Toronto': 'CA',
      'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX', 'America/Buenos_Aires': 'AR',
      'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Cairo': 'EG', 'Africa/Johannesburg': 'ZA',
    };
    if (TZ_MAP[tz]) return TZ_MAP[tz];
  } catch {}
  return 'IN';
}
