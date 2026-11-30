/**
 * "Open mail app": Android = MAIN intent in the APP_EMAIL category (the user's mail app, inbox
 * view, no composer); iOS = `message:` (Mail). Returns false when nothing could be opened.
 */
import { Linking, Platform } from 'react-native';

const FLAG_ACTIVITY_NEW_TASK = 0x10000000;

export async function openMailApp(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      const IntentLauncher = await import('expo-intent-launcher');
      await IntentLauncher.startActivityAsync('android.intent.action.MAIN', {
        category: 'android.intent.category.APP_EMAIL',
        flags: FLAG_ACTIVITY_NEW_TASK,
      });
      return true;
    }
    if (Platform.OS === 'ios') {
      await Linking.openURL('message:');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
