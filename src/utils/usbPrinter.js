import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { ReactNativePosPrinter } from 'react-native-thermal-pos-printer';

const LAST_PRINTER_KEY = 'last_usb_printer';

// Same paper-width contract as bluetoothPrinter.js — keep both files in
// sync so USB and Bluetooth prints always look identical on the same
// paper size.
export const PAPER_WIDTH = {
  MM_58: 32,
  MM_80: 48,
};

// ────────────────────────────────────────────────────────────────────
// Device discovery / connection
// ────────────────────────────────────────────────────────────────────

export async function getUSBDevices() {
  if (Platform.OS !== 'android') {
    throw new Error('USB printing is Android-only.');
  }
  await ReactNativePosPrinter.init();
  const devices = await ReactNativePosPrinter.getDeviceList();
  return (devices || []).filter((d) => d.type === 'USB');
}

export async function connectUSBPrinter(device) {
  const connected = await ReactNativePosPrinter.connectPrinter(device.address, {
    type: 'USB',
  });
  if (connected) {
    await AsyncStorage.setItem(LAST_PRINTER_KEY, JSON.stringify(device));
  }
  return connected;
}

export async function reconnectSavedPrinter() {
  try {
    const saved = await AsyncStorage.getItem(LAST_PRINTER_KEY);
    if (!saved) return false;
    const device = JSON.parse(saved);

    await ReactNativePosPrinter.init();
    const devices = await ReactNativePosPrinter.getDeviceList();

    const stillConnected = devices.find(
      (d) => d.address === device.address && d.type === 'USB'
    );
    if (!stillConnected) {
      console.log('[USB] saved device not in current device list', device, devices);
      return false;
    }

    await ReactNativePosPrinter.connectPrinter(device.address, { type: 'USB' });
    return true;
  } catch (e) {
    console.log('[USB] reconnect failed:', e?.message || e);
    return false;
  }
}

// ────────────────────────────────────────────────────────────────────
// Text sanitizer — IDENTICAL to bluetoothPrinter.js on purpose. Kept in
// its own copy here (instead of a shared import) para simple pa rin ang
// setup mo, pero kung magdadagdag ka pa ng replace rule sa isa, idagdag
// mo rin dito para hindi mag-diverge ulit ang dalawang file.
// ────────────────────────────────────────────────────────────────────
function sanitizeForPrinter(str) {
  return String(str)
    .replace(/₱/g, 'P')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[•·]/g, '-')
    .replace(/[×]/g, 'x')
    .replace(/[÷]/g, '/')
    .replace(/[°]/g, ' deg')
    .replace(/[™®©]/g, '')
    .replace(/[✓✔]/g, 'OK')
    .replace(/[\u00A0\u2000-\u200B]/g, ' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x00-\x7F]/g, '?')
    .replace(/\?{2,}/g, '?')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// Same greedy word-wrap as bluetoothPrinter.js.
function wrapText(str, width) {
  const words = sanitizeForPrinter(str).split(' ').filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= width) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }

    while (current.length > width) {
      lines.push(current.slice(0, width));
      current = current.slice(width);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

// Same overflow-safe row layout as bluetoothPrinter.js.
function row(left, right, width) {
  const cleanLeft = sanitizeForPrinter(left);
  const cleanRight = sanitizeForPrinter(right);

  if (cleanLeft.length + cleanRight.length + 1 > width) {
    const pad = Math.max(0, width - cleanRight.length);
    return `${cleanLeft}\n${' '.repeat(pad)}${cleanRight}`;
  }

  const space = width - cleanLeft.length - cleanRight.length;
  return `${cleanLeft}${' '.repeat(space)}${cleanRight}`;
}

// ────────────────────────────────────────────────────────────────────
// Receipt printing
//
// opts:
//   paperWidth - PAPER_WIDTH.MM_58 (32, default) or PAPER_WIDTH.MM_80 (48)
// ────────────────────────────────────────────────────────────────────
export async function printReceipt(sale, shopInfo, opts = {}) {
  const { paperWidth = PAPER_WIDTH.MM_58 } = opts;

  const saved = await AsyncStorage.getItem(LAST_PRINTER_KEY);
  if (!saved) throw new Error('No USB printer connected');
  const device = JSON.parse(saved);

  const isConnected = await ReactNativePosPrinter.isConnected();
  if (!isConnected) {
    await ReactNativePosPrinter.connectPrinter(device.address, { type: 'USB' });
  }

  // ---- Header ----
  for (const line of wrapText(shopInfo.name, paperWidth)) {
    await ReactNativePosPrinter.printText(line, { align: 'CENTER', bold: true, size: 36 });
  }
  if (shopInfo.address) {
    for (const line of wrapText(shopInfo.address, paperWidth)) {
      await ReactNativePosPrinter.printText(line, { align: 'CENTER', size: 12 });
    }
  }
  await ReactNativePosPrinter.printText(
    sanitizeForPrinter(`${sale.dateStr}  ${sale.timeStr}`),
    { align: 'CENTER', size: 12 }
  );
  await ReactNativePosPrinter.printText('-'.repeat(paperWidth));

  // ---- Customer ----
  for (const line of wrapText(`Customer: ${sale.customer_name || 'Walk-in'}`, paperWidth)) {
    await ReactNativePosPrinter.printText(line);
  }
  await ReactNativePosPrinter.printText('-'.repeat(paperWidth));

  // ---- Items ----
  for (const item of sale.items || []) {
    for (const line of wrapText(item.product_name, paperWidth)) {
      await ReactNativePosPrinter.printText(line);
    }
    await ReactNativePosPrinter.printText(
      row(`  ${item.quantity} x ${Number(item.price).toFixed(2)}`, `P${Number(item.subtotal).toFixed(2)}`, paperWidth)
    );
  }
  await ReactNativePosPrinter.printText('-'.repeat(paperWidth));

  // ---- Totals ----
  await ReactNativePosPrinter.printText(row('TOTAL', `P${Number(sale.total).toFixed(2)}`, paperWidth), {
    bold: true,
  });
  await ReactNativePosPrinter.printText(row('PAID', `P${Number(sale.amount_paid).toFixed(2)}`, paperWidth));
  await ReactNativePosPrinter.printText(row('CHANGE', `P${Number(sale.change).toFixed(2)}`, paperWidth));

  if (sale.is_credit === 1) {
    await ReactNativePosPrinter.printText('-'.repeat(paperWidth));
    await ReactNativePosPrinter.printText(row('UTANG', sale.credit_status.toUpperCase(), paperWidth));
    if (sale.credit_status !== 'paid') {
      await ReactNativePosPrinter.printText(row('Balance', `P${Number(sale.balance).toFixed(2)}`, paperWidth));
    }
  }

  await ReactNativePosPrinter.printText('-'.repeat(paperWidth));

  // ---- Footer ----
  if (shopInfo.footer) {
    for (const line of wrapText(shopInfo.footer, paperWidth)) {
      await ReactNativePosPrinter.printText(line, { align: 'CENTER' });
    }
  }
  await ReactNativePosPrinter.newLine(3);
  await ReactNativePosPrinter.cutPaper();
}