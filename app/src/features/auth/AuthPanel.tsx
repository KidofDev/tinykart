/**
 * SEAM (lead) — the account chooser, reused by onboarding step 2 and Settings → Account.
 * Owned by the `auth` agent, who replaces this placeholder (Google / Apple on iOS / e-mail /
 * continue without account, live validation, show/hide password, "check your inbox").
 * The props are the contract: keep them.
 */
import { Button, Text } from '@/design';
import { useTranslation } from 'react-i18next';

export interface AuthPanelProps {
  /** where the panel is shown: wording and the "continue without account" button differ */
  context: 'onboarding' | 'settings';
  /** signedIn: a session exists; skipped: the user chose to continue without an account */
  onDone: (result: 'signedIn' | 'skipped') => void;
  testID?: string;
}

export function AuthPanel({ context, onDone, testID }: AuthPanelProps) {
  const { t } = useTranslation('onboarding');
  return (
    <>
      <Text color="textDim" testID={testID}>
        {context}
      </Text>
      <Button label={t('next')} block onPress={() => onDone('skipped')} />
    </>
  );
}
