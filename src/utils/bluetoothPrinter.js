import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform } from 'react-native';
import RNBluetoothClassic from 'react-native-bluetooth-classic';

const SAVED_BT_PRINTER_KEY = 'saved_bluetooth_printer';
const SPP_UUID = '00001101-0000-1000-8000-00805F9B34FB'; // standard SPP UUID

export async function requestBluetoothPermissions() {
  if (Platform.OS !== 'android') return true;

  if (Platform.Version >= 31) {
    const granted = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    console.log('[BT] permission results:', JSON.stringify(granted));
    return (
      granted['android.permission.BLUETOOTH_SCAN'] === 'granted' &&
      granted['android.permission.BLUETOOTH_CONNECT'] === 'granted'
    );
  }

  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
  );
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}

// Bluetooth SIG "Class of Device" major class values (already shifted,
// as reported by react-native-bluetooth-classic):
//   256  = Computer
//   512  = Phone
//   768  = LAN / Network Access Point
//   1024 = Audio/Video (headsets, earbuds, speakers — e.g. "TWS")
//   1280 = Peripheral (mice, keyboards)
//   1536 = Imaging (printers, scanners, cameras) <- kasama dito ang mga
//          thermal printer tulad ng VOZY P50 at RPP02N
//   1792 = Wearable
//   2048 = Toy
//   2304 = Health
const BT_MAJOR_CLASS = {
  AUDIO_VIDEO: 1024,
  IMAGING: 1536,
};

export async function scanBluetoothPrinters() {
  const ok = await requestBluetoothPermissions();
  console.log('[BT] permission granted:', ok);
  if (!ok) throw new Error('Bluetooth permission denied');

  const enabled = await RNBluetoothClassic.isBluetoothEnabled();
  console.log('[BT] bluetooth enabled:', enabled);
  if (!enabled) throw new Error('Bluetooth is turned off');

  const paired = await RNBluetoothClassic.getBondedDevices();
  console.log('[BT] raw bonded devices:', JSON.stringify(paired));

  // Alisin ang mga malinaw na hindi printer (earphones/headsets — Audio/Video
  // class), tapos ilagay sa taas ng listahan yung mga na-classify bilang
  // Imaging (ang standard class ng mga thermal printer) para madaling makita.
  const candidates = (paired || []).filter(
    (d) => d?.deviceClass?.majorClass !== BT_MAJOR_CLASS.AUDIO_VIDEO
  );

  candidates.sort((a, b) => {
    const aIsPrinter = a?.deviceClass?.majorClass === BT_MAJOR_CLASS.IMAGING ? 0 : 1;
    const bIsPrinter = b?.deviceClass?.majorClass === BT_MAJOR_CLASS.IMAGING ? 0 : 1;
    return aIsPrinter - bIsPrinter;
  });

  return candidates.map((d) => ({
    device_name: d.name || 'Unknown Device',
    inner_mac_address: d.address,
  }));
}

async function connectByAddress(address) {
  const connected = await RNBluetoothClassic.getConnectedDevices();
  const existing = connected.find((d) => d.address === address);
  if (existing) return existing;

  // Explicit SPP UUID — clone/generic boards (like the P50) sometimes
  // fail to negotiate the connection without this being spelled out.
  return RNBluetoothClassic.connectToDevice(address, {
    connectorType: 'rfcomm',
    delimiter: '',
    serviceUUID: SPP_UUID,
    DELIMITER: '',
  });
}

export async function connectBluetoothPrinter(printer) {
  await connectByAddress(printer.inner_mac_address);
  await AsyncStorage.setItem(SAVED_BT_PRINTER_KEY, JSON.stringify(printer));
}

export async function reconnectSavedBluetoothPrinter() {
  try {
    const saved = await AsyncStorage.getItem(SAVED_BT_PRINTER_KEY);
    if (!saved) return false;
    const printer = JSON.parse(saved);
    await connectByAddress(printer.inner_mac_address);
    return true;
  } catch (e) {
    console.warn('Bluetooth reconnect failed:', e.message);
    return false;
  }
}

// ────────────────────────────────────────────────────────────────────
// ESC/POS receipt builder
// ────────────────────────────────────────────────────────────────────

const ESC = 0x1b;
const GS = 0x1d;

// Common paper widths in characters, using the printer's default Font A.
// 58mm roll → 32 cols is the near-universal standard.
// 80mm roll → 48 cols is the near-universal standard (some boards do
// 42 or 46 instead — if layout still looks slightly off on an 80mm
// printer, try 42 or 46 here).
export const PAPER_WIDTH = {
  MM_58: 32,
  MM_80: 48,
};

const CMD = {
  INIT: [ESC, 0x40],
  ALIGN_LEFT: [ESC, 0x61, 0x00],
  ALIGN_CENTER: [ESC, 0x61, 0x01],
  BOLD_ON: [ESC, 0x45, 0x01],
  BOLD_OFF: [ESC, 0x45, 0x00],
  // Some no-cutter units (P50 included) choke on GS V 1. Use the older
  // "full cut" form as a safer default, and make cutting optional below.
  CUT: [GS, 0x56, 0x00],
  FEED: (n = 1) => [ESC, 0x64, n],
  // Select character code table — 0 = PC437 (USA/standard). Kept purely
  // as a safety net; since the sanitizer below now guarantees every byte
  // sent is plain ASCII (0x00–0x7F), which is identical across virtually
  // every codepage a clone board might boot into, this stops mattering
  // for correctness — it's just a reasonable default.
  CODEPAGE: [ESC, 0x74, 0x00],
};

// ────────────────────────────────────────────────────────────────────
// Text sanitizer
//
// Root cause of the "gibberish"/random-currency-symbol bug: JS strings
// are UTF-16, but each character was being squashed into a single byte
// via `charCodeAt(i) & 0xff`. Any character above U+00FF (curly quotes,
// em/en dashes, ellipsis, accented letters, emoji — all common when a
// shop name/address/footer/customer name is copy-pasted from Word,
// Google Docs, or Messenger) gets truncated to a leftover low byte.
// That stray byte then lands in the printer font's EXTENDED table
// (bytes 128–255), which differs PER PRINTER MODEL/codepage — hence
// random currency symbols or box-drawing glyphs showing up instead of
// the intended character, and why it can look different (or fine) on
// a different unit. Restricting everything to plain ASCII before it
// reaches _text() removes that dependency on codepage entirely, which
// is what makes this flexible across different printer brands.
//
// IMPORTANT FIX: this used to end with `.trim()`, which also eats any
// trailing/leading "\n" that callers append (e.g. `line + '\n'` in
// center()/left()/row()/divider()). That silently deleted every line
// feed before it ever became a byte, which is why the printed receipt
// had everything glued onto a handful of physical lines instead of
// one item/row per line. Trim spaces/tabs only — never newlines.
// ────────────────────────────────────────────────────────────────────
function sanitizeForPrinter(str) {
  return String(str)
    .replace(/₱/g, 'P')                       // peso sign
    .replace(/[\u2018\u2019\u201A]/g, "'")     // curly single quotes / low-9 quote
    .replace(/[\u201C\u201D\u201E]/g, '"')     // curly double quotes
    .replace(/[\u2013\u2014]/g, '-')           // en dash / em dash
    .replace(/\u2026/g, '...')                 // ellipsis
    .replace(/[•·]/g, '-')                     // bullet points
    .replace(/[×]/g, 'x')                      // multiplication sign
    .replace(/[÷]/g, '/')                      // division sign
    .replace(/[°]/g, ' deg')                   // degree sign
    .replace(/[™®©]/g, '')                     // trademark/registered/copyright
    .replace(/[✓✔]/g, 'OK')                    // checkmarks
    .replace(/[\u00A0\u2000-\u200B]/g, ' ')    // nbsp / other unicode spaces
    .normalize('NFKD')                         // decompose accented letters (é -> e + accent mark)
    .replace(/[\u0300-\u036f]/g, '')           // strip the leftover combining accent marks
    .replace(/[^\x00-\x7F\n]/g, '?')           // anything still non-ASCII -> safe fallback (keep \n!)
    .replace(/\?{2,}/g, '?')                   // collapse "??" from surrogate-pair emoji into one
    .replace(/[ \t]+/g, ' ')                   // collapse repeated spaces/tabs (keeps receipt tidy)
    .replace(/^[ \t]+|[ \t]+$/g, '');          // trim only stray spaces/tabs — NEVER "\n" (that's the line feed)
}

// Greedy word-wrap so long product names / shop names / addresses break
// cleanly at the paper's actual width, instead of letting the printer's
// own auto-wrap chop mid-word or misalign the next line.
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

    // Kung mas mahaba pa rin sa width ang isang salita mismo (rare,
    // hal. isang mahabang SKU/code na walang space), hatiin sa width.
    while (current.length > width) {
      lines.push(current.slice(0, width));
      current = current.slice(width);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

class ReceiptBuilder {
  constructor(paperWidth = PAPER_WIDTH.MM_58) {
    this.width = paperWidth;
    this.segments = [];              // 👈 bawat command/text run = 1 segment, hindi na flat array
    this._push(CMD.INIT);
    this._push(CMD.CODEPAGE);
  }

  _push(arr) {
    this.segments.push(arr.slice());   // buong command, hindi puwedeng hatiin
    return this;
  }

  _text(str) {
    const clean = sanitizeForPrinter(str);
    if (!clean) return this;           // walang lalabas na blangkong segment
    const bytes = [];
    for (let i = 0; i < clean.length; i++) {
      bytes.push(clean.charCodeAt(i) & 0xff);
    }
    this.segments.push(bytes);   // buong linya ng text = 1 segment
    return this;
  }

  center(str, bold = false) {
    this._push(CMD.ALIGN_CENTER);
    if (bold) this._push(CMD.BOLD_ON);
    for (const line of wrapText(str, this.width)) {
      this._text(line + '\n');
    }
    if (bold) this._push(CMD.BOLD_OFF);
    return this;
  }

  left(str) {
    this._push(CMD.ALIGN_LEFT);
    for (const line of wrapText(str, this.width)) {
      this._text(line + '\n');
    }
    return this;
  }

  row(left, right, width = this.width) {
    this._push(CMD.ALIGN_LEFT);
    const cleanLeft = sanitizeForPrinter(left);
    const cleanRight = sanitizeForPrinter(right);

    // Kung hindi kasya sa isang linya ang left+right, ilagay sa
    // magkahiwalay na linya (right-aligned) imbes na piliting i-squeeze
    // sa 1 space na lang — dito kadalasan nagmumukhang "hindi sakto"
    // ang layout kapag mahaba ang label o malaking amount.
    if (cleanLeft.length + cleanRight.length + 1 > width) {
      this._text(cleanLeft + '\n');
      const pad = Math.max(0, width - cleanRight.length);
      this._text(' '.repeat(pad) + cleanRight + '\n');
      return this;
    }

    const space = width - cleanLeft.length - cleanRight.length;
    this._text(cleanLeft + ' '.repeat(space) + cleanRight + '\n');
    return this;
  }

  divider(width = this.width) {
    this._push(CMD.ALIGN_LEFT);
    this._text('-'.repeat(width) + '\n');
    return this;
  }

  feed(n = 1) {
    this._push(CMD.FEED(n));
    return this;
  }

  cut() {
    this._push(CMD.CUT);
    return this;
  }

  // Ginagamit pa rin ito ng ibang parte ng code na umaasa sa flat bytes
  toBytes() {
    return this.segments.flat();
  }

  toSegments() {
    return this.segments;
  }
}

// FIX: padding index bug. `chars` only has 64 valid indices (0-63), so
// `chars[64]` was `undefined` — and string concatenation silently turned
// that into the literal text "undefined" inside the base64 output. Any
// chunk whose byte length wasn't a multiple of 3 (i.e. almost every real
// chunk) got corrupted this way, which is what produced the "¥#fêw¥"-style
// garbage glyphs on the printout. Proper base64 padding is the '=' char.
function base64Encode(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  let i = 0;
  while (i < str.length) {
    const c1 = str.charCodeAt(i++);
    const c2 = i < str.length ? str.charCodeAt(i++) : NaN;
    const c3 = i < str.length ? str.charCodeAt(i++) : NaN;

    const e1 = c1 >> 2;
    const e2 = ((c1 & 3) << 4) | (isNaN(c2) ? 0 : c2 >> 4);
    const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (isNaN(c3) ? 0 : c3 >> 6);
    const e4 = isNaN(c3) ? 64 : c3 & 63;

    output +=
      chars[e1] +
      chars[e2] +
      (e3 === 64 ? '=' : chars[e3]) +
      (e4 === 64 ? '=' : chars[e4]);
  }
  return output;
}

function bytesToBase64(byteArray) {
  let binary = '';
  byteArray.forEach((b) => { binary += String.fromCharCode(b); });
  return base64Encode(binary);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Cheap SPP boards (P50 clones especially) have tiny internal buffers.
// Sending everything in one write() often drops or corrupts data.
// Chunk it small and pace it out. chunkSize/delayMs are exposed via
// opts in printReceiptBluetooth so slower/older boards can be tuned
// without touching this function.
async function writeChunked(device, segments, chunkSize = 100, delayMs = 40) {
  let currentChunk = [];

  for (const segment of segments) {
    // Kapag mas malaki na ang kasalukuyang chunk + susunod na segment kaysa chunkSize,
    // i-flush muna ang naipon bago idagdag ang bagong segment — HINDI hahatiin ang segment.
    if (currentChunk.length > 0 && currentChunk.length + segment.length > chunkSize) {
      const b64 = bytesToBase64(currentChunk);
      await device.write(b64, 'base64');
      await sleep(delayMs);
      currentChunk = [];
    }
    currentChunk.push(...segment);
  }

  if (currentChunk.length > 0) {
    const b64 = bytesToBase64(currentChunk);
    await device.write(b64, 'base64');
    await sleep(delayMs);
  }
}

// opts:
//   cut         - default true, set false if the unit has no cutter
//   paperWidth  - PAPER_WIDTH.MM_58 (32, default) or PAPER_WIDTH.MM_80 (48)
//                 or any custom integer if your printer's manual says otherwise
//   chunkSize   - default 100, lower it (e.g. 60) if an older/cheaper
//                 board still drops characters
//   delayMs     - default 40, raise it if that still isn't enough
export async function printReceiptBluetooth(sale, shopInfo, opts = {}) {
  const {
    cut = true,
    paperWidth = PAPER_WIDTH.MM_58,
    chunkSize = 100,
    delayMs = 40,
  } = opts;

  const saved = await AsyncStorage.getItem(SAVED_BT_PRINTER_KEY);
  if (!saved) throw new Error('No Bluetooth printer connected');
  const printer = JSON.parse(saved);

  const device = await connectByAddress(printer.inner_mac_address);

  const b = new ReceiptBuilder(paperWidth);
  b.center(shopInfo.name, true);
  if (shopInfo.address) b.center(shopInfo.address);
  b.divider();
  b.left(sale.customer_name || 'Walk-in Customer');
  b.left(`${sale.dateStr}  ${sale.timeStr}`);
  b.divider();

  (sale.items || []).forEach((item) => {
    b.left(item.product_name);
    b.row(
      `  ${item.quantity} x ${Number(item.price).toFixed(2)}`,
      `P${Number(item.subtotal).toFixed(2)}`
    );
  });

  b.divider();
  b.row('Total', `P${Number(sale.total).toFixed(2)}`);
  b.row('Paid', `P${Number(sale.amount_paid).toFixed(2)}`);
  b.row('Change', `P${Number(sale.change).toFixed(2)}`);

  if (sale.is_credit === 1) {
    b.divider();
    b.row('UTANG', sale.credit_status.toUpperCase());
    if (sale.credit_status !== 'paid') {
      b.row('Balance', `P${Number(sale.balance).toFixed(2)}`);
    }
  }

  b.divider();
  if (shopInfo.footer) b.center(shopInfo.footer);
  b.feed(3);
  if (cut) b.cut();

  await writeChunked(device, b.toSegments(), chunkSize, delayMs);
}