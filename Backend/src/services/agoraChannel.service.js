import { env } from '../config/env.js';

/**
 * ปิดแชนแนล Agora จากฝั่ง Server ด้วย Channel Management REST API (kicking-rule)
 * เตะทุกคนออกและกันเข้าใหม่นานเท่าอายุ Token
 * ต้องตั้ง AGORA_CUSTOMER_ID / AGORA_CUSTOMER_SECRET (คนละค่ากับ App Certificate)
 * คืน 'closed' | 'skipped' (ไม่ได้ตั้งค่า) | 'failed'
 */
export async function closeAgoraChannel(channelName) {
  const { AGORA_APP_ID, AGORA_CUSTOMER_ID, AGORA_CUSTOMER_SECRET, AGORA_TOKEN_TTL_SECONDS } = env;
  if (!AGORA_APP_ID || !AGORA_CUSTOMER_ID || !AGORA_CUSTOMER_SECRET) return 'skipped';
  try {
    const res = await fetch('https://api.agora.io/dev/v1/kicking-rule', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${AGORA_CUSTOMER_ID}:${AGORA_CUSTOMER_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appid: AGORA_APP_ID,
        cname: String(channelName),
        time: Math.min(1440, Math.ceil(AGORA_TOKEN_TTL_SECONDS / 60) + 1), // นาที
        privileges: ['join_channel'],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) return 'closed';
    console.warn(`Agora kicking-rule failed: HTTP ${res.status}`);
  } catch (err) {
    console.warn('Agora kicking-rule failed:', err.message);
  }
  return 'failed';
}
