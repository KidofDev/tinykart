/** Landing of the invitation link `chronokart://stand/join?code=XXXXXX`. */
import { Redirect, useLocalSearchParams } from 'expo-router';

import { normalizeCode } from '@chrono/stand-protocol';

export default function JoinRoute() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const c = normalizeCode(String(code ?? ''));
  return c ? (
    <Redirect href={{ pathname: '/stand/watch', params: { code: c } }} />
  ) : (
    <Redirect href="/stand" />
  );
}
