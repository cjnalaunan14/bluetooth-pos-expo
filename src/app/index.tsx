import { router } from 'expo-router';
import { useEffect } from 'react';
import { isSessionValid } from '../utils/session';

export default function Index() {
  useEffect(() => {
    // Simulan ang pakikinig sa internet connection — mag-a-auto-sync
    // sa Supabase tuwing may connection, sa buong buhay ng app session.

    setTimeout(async () => {
      const valid = await isSessionValid();
      router.replace(valid ? '/(tabs)/dashboard' : '/login');
    }, 1500);
  }, []);

  return null;
}