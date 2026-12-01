import { isBackendConfigured, readAuthEnv } from '../client';

describe('readAuthEnv', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  it('prefers the publishable key and falls back to the legacy anon key', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
    delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = ' legacy ';
    expect(readAuthEnv().key).toBe('legacy');
    expect(isBackendConfigured(readAuthEnv())).toBe(true);
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_1';
    expect(readAuthEnv().key).toBe('sb_publishable_1');
  });
});
