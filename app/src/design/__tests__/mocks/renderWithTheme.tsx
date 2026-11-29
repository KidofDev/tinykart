import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { render } from '@testing-library/react-native';

import i18n from '@/i18n';

import type { ColorScheme } from '../../contract';
import { ThemeProvider } from '../../theme';

/** Renders inside the design ThemeProvider with English strings. */
export async function renderWithTheme(ui: ReactElement, scheme: ColorScheme = 'dark') {
  if (i18n.language !== 'en') await i18n.changeLanguage('en');
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider forceScheme={scheme}>{ui}</ThemeProvider>
    </I18nextProvider>,
  );
}
