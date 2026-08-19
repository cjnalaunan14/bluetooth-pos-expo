import AsyncStorage from '@react-native-async-storage/async-storage';

const SESSION_KEY = 'pos_session';

// ── Cooldown / session duration ──────────────────────────────────────
// Change this single value to adjust how long a login stays valid.
// Examples:
//   1000 * 60 * 60 * 24        -> 1 day
//   1000 * 60 * 60 * 24 * 7    -> 7 days (default below)
//   1000 * 60 * 60 * 24 * 30   -> 30 days
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export const saveSession = async (username) => {
  const session = {
    username,
    loggedInAt: Date.now(),
  };
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

// Returns true if there's a still-valid (non-expired) session saved.
export const isSessionValid = async () => {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return false;

    const session = JSON.parse(raw);
    const age = Date.now() - session.loggedInAt;

    if (age > SESSION_DURATION_MS) {
      await AsyncStorage.removeItem(SESSION_KEY); // expired — clean it up
      return false;
    }

    return true;
  } catch (err) {
    console.log('Session check failed:', err);
    return false;
  }
};

export const clearSession = async () => {
  await AsyncStorage.removeItem(SESSION_KEY);
};