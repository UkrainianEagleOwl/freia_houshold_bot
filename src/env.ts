export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  ASSETS: Fetcher;
  BOT_TOKEN: string;       // secret
  ENC_KEY: string;         // secret, base64 of 32 random bytes
  WEBHOOK_SECRET: string;  // secret
  ALLOWED_USER_IDS: string;
  APP_URL?: string;        // your workers.dev address, used by reminder messages
}

export interface User {
  tg_id: number;
  first_name: string;
  display_name?: string | null;
  partner_word?: string | null;
  mascot: string;
  lang: string;
  can_notify: number;
}
