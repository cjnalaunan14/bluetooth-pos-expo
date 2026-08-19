import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { db } from '../db';

const DB_NAME = 'pos.db';
const DB_PATH = `${FileSystem.documentDirectory}SQLite/${DB_NAME}`;
const SAFETY_COPY_PATH = `${FileSystem.cacheDirectory}pos-pre-restore-safety.db`;

// ────────────────────────────────────────────────────────────────────
// BACKUP
// ────────────────────────────────────────────────────────────────────
// expo-sqlite runs in WAL (write-ahead log) journal mode by default.
// That means recent writes can still be sitting in a separate `pos.db-wal`
// file and NOT yet inside `pos.db` itself. If we just copy `pos.db` as-is,
// a backup taken right after a sale could be missing that sale.
// `PRAGMA wal_checkpoint(TRUNCATE)` forces everything in the WAL back
// into the main file and empties the WAL, so a single-file copy of
// `pos.db` is guaranteed complete and consistent.
export async function backupDatabase() {
  db.execSync('PRAGMA wal_checkpoint(TRUNCATE);');

  const dbInfo = await FileSystem.getInfoAsync(DB_PATH);
  if (!dbInfo.exists) {
    throw new Error('Hindi nahanap ang database file.');
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${FileSystem.cacheDirectory}pos-backup-${timestamp}.db`;

  await FileSystem.copyAsync({ from: DB_PATH, to: backupPath });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Hindi available ang pag-share ng file sa device na ito.');
  }

  await Sharing.shareAsync(backupPath, {
    mimeType: 'application/octet-stream',
    dialogTitle: 'I-save ang Backup ng Store Data',
    UTI: 'public.database',
  });
}

// ────────────────────────────────────────────────────────────────────
// RESTORE
// ────────────────────────────────────────────────────────────────────
// Steps, in order, so we never lose data if something goes wrong midway:
//   1. Let the user pick a file.
//   2. Sanity-check it's actually a SQLite file (checks the standard
//      16-byte "SQLite format 3" header) — protects against someone
//      accidentally picking a photo or random file.
//   3. Make a safety copy of the CURRENT db first, in case the picked
//      file turns out to be corrupted/incompatible.
//   4. Close the live db connection (required before overwriting the
//      file it has open) and overwrite pos.db with the picked file.
//      Also clear out any leftover -wal/-shm files so old WAL data
//      doesn't get mixed with the restored file.
//   5. Open a fresh connection and run `PRAGMA integrity_check` — if
//      the restored file is damaged, roll back to the safety copy.
//
// IMPORTANT: after a successful restore, the rest of the app is still
// holding the OLD (now-closed) `db` connection object from `db.js`,
// since it was created once at import time. The app MUST be fully
// closed and reopened after this resolves — there's no safe way to
// hot-swap that shared connection everywhere it's used. Show the user
// a clear instruction for this (handled in the Dashboard UI, not here).
export async function restoreDatabase() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/octet-stream', 'application/x-sqlite3', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets?.length) {
    return false; // user cancelled — nothing changed
  }

  const pickedUri = result.assets[0].uri;

  // Validate: real SQLite files always start with this exact header.
  const header = await FileSystem.readAsStringAsync(pickedUri, {
    encoding: FileSystem.EncodingType.UTF8,
    length: 16,
    position: 0,
  });
  if (!header.startsWith('SQLite format 3')) {
    throw new Error('Hindi valid na SQLite backup file ang pinili mo.');
  }

  // Safety copy of the CURRENT database before we touch anything.
  db.execSync('PRAGMA wal_checkpoint(TRUNCATE);');
  await FileSystem.copyAsync({ from: DB_PATH, to: SAFETY_COPY_PATH });

  try {
    db.closeSync();

    // Clear stale WAL/SHM files so they don't get read alongside the
    // restored main file (they belong to the OLD database, not this one).
    for (const suffix of ['-wal', '-shm']) {
      const p = `${DB_PATH}${suffix}`;
      const info = await FileSystem.getInfoAsync(p);
      if (info.exists) await FileSystem.deleteAsync(p, { idempotent: true });
    }

    await FileSystem.copyAsync({ from: pickedUri, to: DB_PATH });

    // Re-open briefly just to confirm the restored file isn't corrupted.
    const SQLite = require('expo-sqlite');
    const check = SQLite.openDatabaseSync(DB_NAME);
    const result = check.getFirstSync('PRAGMA integrity_check;');
    check.closeSync();

    if (!result || result.integrity_check !== 'ok') {
      throw new Error('Sira o hindi kumpleto ang napiling backup file.');
    }

    return true;
  } catch (e) {
    // Roll back to the safety copy so the store never ends up with a
    // broken/missing database.
    await FileSystem.copyAsync({ from: SAFETY_COPY_PATH, to: DB_PATH }).catch(() => {});
    throw e;
  }
}