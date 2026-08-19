import { useSegments } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import BluetoothPrinterPickerModal from '../../components/BluetoothPrinterPickerModal';
import USBPrinterPickerModal from '../../components/USBPrinterPickerModal';
import { db } from '../../db';
import { printReceiptBluetooth, reconnectSavedBluetoothPrinter } from '../../utils/bluetoothPrinter';
import { printReceipt, reconnectSavedPrinter } from '../../utils/usbPrinter';


// ──────────────────────────────────────────────────────────────────────
// AUTO-CATEGORIZATION
// Instead of relying on whatever was typed into the `category` column
// (which may be blank/"Uncategorized" for old rows), we figure out the
// right category automatically from the product name + variant text.
// This means the sorting/grouping always works correctly no matter what
// was saved in the database — add a new product, and it just slots into
// the right chip.
//
// Order matters: more specific rules should go first since the first
// matching keyword wins.
// ──────────────────────────────────────────────────────────────────────
const SHOP_INFO = {
  name: "SHIRLEY'S STORE",
  address: '',
  footer: '',
};

const CATEGORY_RULES = [
  {
    category: 'Cups & Bowls',
    keywords: ['plastic cup', 'paper cup', 'paper bowl', 'milktea cup', 'dome lid', 'flat lid', 'lid'],
  },
  {
    category: 'Bags & Wrappers',
    keywords: [
      'sando bag', 'quality bag', 'jumper bag', 'roll bag', 'ice bag', 'rolex',
      'mahabang plastic', 'supot', 'plastic food bag', 'plastic burger', 'plastic hotdog',
      'plastic footlong', 'plastic milktea', 'burger', 'hotdog', 'footlong bag',
    ],
  },
  {
    category: 'Plates, Trays & Boxes',
    keywords: ['paper plate', 'aluminum tray', 'bilao', 'styro', 'noodle box'],
  },
  {
    category: 'Utensils & Straws',
    keywords: ['spoon', 'fork', 'straw'],
  },
  {
    category: 'Containers, Jars & Foil',
    keywords: ['peanut jar', 'tub re', 'tub', ' ro ', 'aluminum foil', 'cling wrap', 'jar'],
  },
  {
    category: 'Tissue & Paper Goods',
    keywords: ['tissue', 'facial', 'napkin'],
  },
  {
    category: 'Sugar',
    keywords: ['sugar'],
  },
  {
    category: 'Seasonings, Condiments & Oil',
    keywords: [
      'asin', 'paminta', 'mantika', 'betsin', 'magic sarap', 'achuete', 'oyster',
      'cheesemix', 'cheese powder', 'gulaman', 'vetsin', 'toyo', 'suka', 'patis',
    ],
  },
  {
    category: 'Noodles, Pasta & Flour',
    keywords: [
      'pancit', 'bihon', 'canton', 'macaroni', 'flour', 'harina', 'corn starch',
      'cassava', 'glutenous', 'noodles', 'pasta',
    ],
  },
  {
    category: 'Dry Goods',
    keywords: [
      'fried garlic', 'garlic', 'sago', 'sesame', 'popcorn', 'malagkit', 'mani',
      'uling', 'rice', 'peanut',
    ],
  },
  {
    category: 'Beverages (Palamig)',
    keywords: [
      'tasty', 'injoy melon', 'chemag', 'palamig', 'iced tea', 'lemonade',
      'pineapple', 'cucumber',
    ],
  },
  {
    category: 'Ice Cream & Frozen',
    keywords: [
      'ice cream', 'cone', 'sundae', 'cream cup', 'cream bar', 'pinipig',
      'ice pop', 'fruity lolly', 'dairy cream', 'coolers', 'ice candy', 'butter',
    ],
  },
];


const FALLBACK_CATEGORY = 'Others';

// Returns the best-matching category for a given product. Falls back to
// whatever is already stored in the `category` column, and finally to
// FALLBACK_CATEGORY if nothing matches.

const getAutoCategory = (product) => {
  const haystack = `${product.product_name || ''} ${product.variant || ''}`.toLowerCase();

  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.category;
    }
  }

  // No keyword matched — use the saved category if it's meaningful,
  // otherwise dump it into "Others" so it's still easy to find.
  if (product.category && product.category.trim() && product.category !== 'Uncategorized') {
    return product.category;
  }

  return FALLBACK_CATEGORY;
};

const nowLocal = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export default function POS() {
  const [products, setProducts] = useState([]); // raw variant rows (category auto-resolved)
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const pendingOnDoneRef = useRef(null);

  // cart key = `${productId}:piece` or `${productId}:bundle`
  const [cart, setCart] = useState({});

  const [cartVisible, setCartVisible] = useState(false);
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [isCredit, setIsCredit] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [customerSuggestions, setCustomerSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [existingCreditId, setExistingCreditId] = useState(null);
// ── Receipt printing ─────────────────────────────────────────────────
const [wantReceipt, setWantReceipt] = useState(true);
const [methodModalVisible, setMethodModalVisible] = useState(false);
const [printerModalVisible, setPrinterModalVisible] = useState(false);   // USB picker
const [bluetoothModalVisible, setBluetoothModalVisible] = useState(false); // Bluetooth picker
const [printing, setPrinting] = useState(false);
const [pendingPrintPayload, setPendingPrintPayload] = useState(null);
  // Variant picker modal state
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerGroup, setPickerGroup] = useState(null); // { category, product_name, variants: [...] }
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [selectedMode, setSelectedMode] = useState('piece'); // 'piece' | 'bundle'
  const [pickerQty, setPickerQty] = useState(1);

  const segments = useSegments();

  useEffect(() => {
    if (segments.includes('(tabs)') && segments.includes('pos')) {
      loadProducts();
    }
  }, [segments]);

  const loadProducts = () => {
    ensureSchema();
    ensureSalesSchema(); 
    const rows = db.getAllSync(
      `SELECT * FROM products ORDER BY product_name ASC, variant ASC;`
    );

    // Override/normalize category using the auto-categorizer so grouping,
    // chips, and sorting are always consistent regardless of what's saved.
    const categorized = rows
      .map((row) => ({ ...row, category: getAutoCategory(row) }))
      .sort((a, b) => {
        if (a.category !== b.category) return a.category.localeCompare(b.category);
        if (a.product_name !== b.product_name) return a.product_name.localeCompare(b.product_name);
        return (a.variant || '').localeCompare(b.variant || '');
      });

    setProducts(categorized);
  };

  // Extends `sales` with credit/utang tracking columns. Safe to call repeatedly.
const ensureSalesSchema = () => {
  db.execSync(
    `CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT,
      total REAL,
      amount_paid REAL,
      change REAL,
      is_credit INTEGER DEFAULT 0,
      credit_status TEXT DEFAULT 'paid',
      balance REAL DEFAULT 0,
      deadline TEXT,
      created_at TEXT
    );`
  );

  const columns = db.getAllSync(`PRAGMA table_info(sales);`);
  const columnNames = columns.map((c) => c.name);

  if (!columnNames.includes('is_credit')) db.execSync(`ALTER TABLE sales ADD COLUMN is_credit INTEGER DEFAULT 0;`);
  if (!columnNames.includes('credit_status')) db.execSync(`ALTER TABLE sales ADD COLUMN credit_status TEXT DEFAULT 'paid';`);
  if (!columnNames.includes('balance')) db.execSync(`ALTER TABLE sales ADD COLUMN balance REAL DEFAULT 0;`);
  if (!columnNames.includes('deadline')) db.execSync(`ALTER TABLE sales ADD COLUMN deadline TEXT;`);
  if (!columnNames.includes('created_at')) db.execSync(`ALTER TABLE sales ADD COLUMN created_at TEXT;`);
};
 
const searchCustomers = (query) => {
  if (!query.trim()) {
    setCustomerSuggestions([]);
    return;
  }
  const rows = db.getAllSync(
    `SELECT customer_name,
            SUM(CASE WHEN credit_status != 'paid' THEN balance ELSE 0 END) as active_balance,
            MAX(CASE WHEN credit_status != 'paid' THEN id END) as active_id,
            MAX(CASE WHEN credit_status != 'paid' THEN deadline END) as active_deadline
     FROM sales
     WHERE is_credit = 1
       AND customer_name != 'Walk-in Customer'
       AND customer_name LIKE ?
     GROUP BY customer_name
     ORDER BY customer_name ASC
     LIMIT 6;`,
    [`%${query}%`]
  );
  setCustomerSuggestions(rows);
};// Same forward-compatible migration as Inventory — safe to call repeatedly.
  const ensureSchema = () => {
    db.execSync(
      `CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT,
        product_name TEXT,
        variant TEXT,
        price REAL,
        stock INTEGER,
        bundle_price REAL,
        bundle_quantity INTEGER
      );`
    );

    const columns = db.getAllSync(`PRAGMA table_info(products);`);
    const columnNames = columns.map((c) => c.name);

    if (columnNames.includes('name') && !columnNames.includes('product_name')) {
      db.execSync(`ALTER TABLE products ADD COLUMN category TEXT;`);
      db.execSync(`ALTER TABLE products ADD COLUMN product_name TEXT;`);
      db.execSync(`ALTER TABLE products ADD COLUMN variant TEXT;`);
      db.execSync(`ALTER TABLE products ADD COLUMN bundle_price REAL;`);
      db.execSync(`ALTER TABLE products ADD COLUMN bundle_quantity INTEGER;`);
      db.execSync(
        `UPDATE products
         SET product_name = name, variant = 'Default', category = 'Uncategorized'
         WHERE product_name IS NULL;`
      );
    } else {
      if (!columnNames.includes('category')) db.execSync(`ALTER TABLE products ADD COLUMN category TEXT;`);
      if (!columnNames.includes('product_name')) db.execSync(`ALTER TABLE products ADD COLUMN product_name TEXT;`);
      if (!columnNames.includes('variant')) db.execSync(`ALTER TABLE products ADD COLUMN variant TEXT;`);
      if (!columnNames.includes('bundle_price')) db.execSync(`ALTER TABLE products ADD COLUMN bundle_price REAL;`);
      if (!columnNames.includes('bundle_quantity')) db.execSync(`ALTER TABLE products ADD COLUMN bundle_quantity INTEGER;`);
    }
  };

  // ── Grouping by product (category + product_name) ──────────────────────

  // Categories are derived from CATEGORY_RULES order (so the chip bar is
  // stable/predictable) instead of however they happened to appear in data.
  const presentCategories = new Set(products.map((p) => p.category));
  const orderedKnownCategories = CATEGORY_RULES.map((r) => r.category).filter((c) => presentCategories.has(c));
  const hasOthers = presentCategories.has(FALLBACK_CATEGORY);
  const categories = ['All', ...orderedKnownCategories, ...(hasOthers ? [FALLBACK_CATEGORY] : [])];

  const matchesSearch = (item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.product_name?.toLowerCase().includes(q) ||
      item.variant?.toLowerCase().includes(q) ||
      item.category?.toLowerCase().includes(q)
    );
  };

  const categoryFiltered = products.filter(
    (p) => activeCategory === 'All' || p.category === activeCategory
  );

  const visibleProducts = categoryFiltered.filter(matchesSearch);

  // Group into { key: category::product_name -> { category, product_name, variants: [] } }
  const groups = {};
  visibleProducts.forEach((item) => {
    const key = `${item.category}::${item.product_name}`;
    if (!groups[key]) {
      groups[key] = {
        category: item.category,
        product_name: item.product_name,
        variants: [],
      };
    }
    groups[key].variants.push(item);
  });
  const productGroups = Object.values(groups);

  // ── Cart helpers ─────────────────────────────────────────────────────

  const cartKey = (variantId, mode) => `${variantId}:${mode}`;

  const stockUsedFor = (variantId) => {
    // Sum piece qty + (bundle qty * bundle_quantity) already in cart for this variant
    const piece = cart[cartKey(variantId, 'piece')];
    const bundle = cart[cartKey(variantId, 'bundle')];
    const variant = products.find((p) => p.id === variantId);
    const bundleUnits = bundle && variant?.bundle_quantity ? bundle.count * variant.bundle_quantity : 0;
    const pieceUnits = piece ? piece.count : 0;
    return pieceUnits + bundleUnits;
  };

  const openPicker = (group) => {
    setPickerGroup(group);
    const firstAvailable = group.variants.find((v) => v.stock > 0) || group.variants[0];
    setSelectedVariantId(firstAvailable.id);
    setSelectedMode('piece');
    setPickerQty(1);
    setPickerVisible(true);
  };

  const closePicker = () => {
    setPickerVisible(false);
    setPickerGroup(null);
    setSelectedVariantId(null);
  };

  const selectedVariant = pickerGroup?.variants.find((v) => v.id === selectedVariantId);

  const unitsPerPick = selectedMode === 'bundle' && selectedVariant?.bundle_quantity
    ? selectedVariant.bundle_quantity
    : 1;

  const remainingStock = selectedVariant
    ? selectedVariant.stock - stockUsedFor(selectedVariant.id)
    : 0;

  const maxPickerQty = selectedVariant
    ? Math.max(0, Math.floor(remainingStock / unitsPerPick))
    : 0;

  const addPickerToCart = () => {
    if (!selectedVariant) return;

    if (pickerQty < 1) {
      Alert.alert('Invalid Quantity', 'Quantity must be at least 1.');
      return;
    }

    const unitsNeeded = pickerQty * unitsPerPick;
    if (unitsNeeded > remainingStock) {
      Alert.alert('Out of Stock', `Not enough stock. Only ${remainingStock} unit(s) available.`);
      return;
    }

    const key = cartKey(selectedVariant.id, selectedMode);

    setCart((prev) => {
      const existing = prev[key];
      const count = existing ? existing.count + pickerQty : pickerQty;
      return {
        ...prev,
        [key]: {
          variantId: selectedVariant.id,
          product_name: pickerGroup.product_name,
          category: pickerGroup.category,
          variant: selectedVariant.variant,
          mode: selectedMode,
          unitPrice: selectedMode === 'bundle' ? selectedVariant.bundle_price : selectedVariant.price,
          unitsPerPick,
          count,
        },
      };
    });

    closePicker();
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) => {
      const item = prev[key];
      if (!item) return prev;
      const newCount = item.count + delta;

      if (delta > 0) {
        const variant = products.find((p) => p.id === item.variantId);
        const usedElsewhere = stockUsedFor(item.variantId) - item.count; // exclude this line itself
        const available = (variant?.stock || 0) - usedElsewhere;
        const unitsIfIncreased = newCount * item.unitsPerPick;
        if (unitsIfIncreased > available) {
          Alert.alert('Out of Stock', `${item.product_name} (${item.variant}) has no more available stock.`);
          return prev;
        }
      }

      if (newCount <= 0) {
        const { [key]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [key]: { ...item, count: newCount } };
    });
  };

  const clearCart = () => setCart({});

  const cartLines = Object.entries(cart).map(([key, item]) => ({ key, ...item }));
  const totalItems = cartLines.reduce((sum, l) => sum + l.count, 0);
  const totalPrice = cartLines.reduce((sum, l) => sum + l.unitPrice * l.count, 0);
  const change = parseFloat(amountPaid || 0) - totalPrice;
  const paidValue = amountPaid === '' ? 0 : parseFloat(amountPaid);
  const creditBalance = Math.max(totalPrice - (isNaN(paidValue) ? 0 : paidValue), 0);

  // ── Checkout ─────────────────────────────────────────────────────────
const resetCheckoutForm = () => {
  setCustomerName('');
  setAmountPaid('');
  setIsCredit(false);
  setDeadline('');
  setCustomerSuggestions([]);
  setShowSuggestions(false);
  setExistingCreditId(null);
};

const formatReceiptDate = (str) => {
  const d = new Date(str);
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatReceiptTime = (str) => {
  const d = new Date(str);
  return d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });
};

const doPrint = async (payload, method) => {
  try {
    setPrinting(true);
    if (method === 'bluetooth') {
      await printReceiptBluetooth(payload, SHOP_INFO);
    } else {
      await printReceipt(payload, SHOP_INFO);
    }
  } catch (e) {
    Alert.alert(
      'Print Error',
      method === 'bluetooth'
        ? 'Hindi na-print. I-check ang Bluetooth connection ng printer mo.'
        : 'Hindi na-print. I-check ang USB/OTG connection ng printer mo.'
    );
  } finally {
    setPrinting(false);
    pendingOnDoneRef.current?.();
    pendingOnDoneRef.current = null;
  }
};

// Auto-detects kung may connected na printer (USB priority, tapos Bluetooth).
// Kung wala, saka lang lalabas yung chooser modal.
const handleAutoPrint = async (payload, onDone) => {
  pendingOnDoneRef.current = onDone;
  setPendingPrintPayload(payload);
  setPrinting(true);

  const usbReconnected = await reconnectSavedPrinter().catch(() => false);
  if (usbReconnected) {
    setPrinting(false);
    await doPrint(payload, 'usb');
    return;
  }

  const btReconnected = await reconnectSavedBluetoothPrinter().catch(() => false);
  if (btReconnected) {
    setPrinting(false);
    await doPrint(payload, 'bluetooth');
    return;
  }

  setPrinting(false);
  setMethodModalVisible(true); // hihintayin ang pagpili ng user
};

const chooseUsb = async () => {
  setMethodModalVisible(false);
  setPrinting(true);
  const reconnected = await reconnectSavedPrinter();
  setPrinting(false);

  if (reconnected) {
    await doPrint(pendingPrintPayload, 'usb');
  } else {
    setPrinterModalVisible(true);
  }
};

const chooseBluetooth = async () => {
  setMethodModalVisible(false);
  setPrinting(true);
  const reconnected = await reconnectSavedBluetoothPrinter();
  setPrinting(false);

  if (reconnected) {
    await doPrint(pendingPrintPayload, 'bluetooth');
  } else {
    setBluetoothModalVisible(true);
  }
};

const onPrinterConnected = async () => {
  if (pendingPrintPayload) await doPrint(pendingPrintPayload, 'usb');
};

const onBluetoothConnected = async () => {
  if (pendingPrintPayload) await doPrint(pendingPrintPayload, 'bluetooth');
};
const completeSale = () => {
  if (cartLines.length === 0) {
    Alert.alert('Empty Cart', 'Please add items to the cart first.');
    return;
  }

  const paid = amountPaid === '' ? 0 : parseFloat(amountPaid);

  if (isCredit) {
    if (!customerName.trim()) {
      Alert.alert('Missing Info', 'Customer name is required for credit/utang sales.');
      return;
    }
    if (amountPaid !== '' && isNaN(paid)) {
      Alert.alert('Invalid Amount', 'Please enter a valid initial payment, or leave it blank.');
      return;
    }
    if (paid > totalPrice) {
      Alert.alert('Invalid Amount', 'Initial payment cannot be more than the total.');
      return;
    }
  } else {
    if (!amountPaid || isNaN(paid)) {
      Alert.alert('Missing Info', 'Please enter the amount paid.');
      return;
    }
    if (paid < totalPrice) {
      Alert.alert('Insufficient Payment', `Amount paid is less than total (₱${totalPrice.toFixed(2)}).`);
      return;
    }
  }

  let saleId;
  let finalBalance = 0;
  let finalDeadline = deadline;
  let changeAmount = 0;

  if (isCredit && existingCreditId) {
    // Same customer already has an open tab — merge into it as ONE running
    // balance instead of creating a brand new, separate credit record.
    const existing = db.getFirstSync(`SELECT * FROM sales WHERE id = ?;`, [existingCreditId]);

    const newTotal = existing.total + totalPrice;
    const newAmountPaid = existing.amount_paid + paid;
    const newBalance = Math.max(newTotal - newAmountPaid, 0);
    const newStatus = newBalance <= 0 ? 'paid' : newAmountPaid > 0 ? 'partial' : 'unpaid';
    const mergedDeadline = deadline || existing.deadline;

    db.runSync(
  `UPDATE sales SET total = ?, amount_paid = ?, balance = ?, credit_status = ?, deadline = ?, paid_at = ? WHERE id = ?;`,
  [newTotal, newAmountPaid, newBalance, newStatus, mergedDeadline, newStatus === 'paid' ? nowLocal() : null, existingCreditId]
);

    saleId = existingCreditId;
    finalBalance = newBalance;
    finalDeadline = mergedDeadline;
  } else {
    const balance = isCredit ? Math.max(totalPrice - paid, 0) : 0;
    const creditStatus = !isCredit ? 'paid' : balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    changeAmount = isCredit ? 0 : paid - totalPrice;

    const result = db.runSync(
  `INSERT INTO sales (customer_name, total, amount_paid, change, is_credit, credit_status, balance, deadline, created_at, paid_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
  [
    customerName || 'Walk-in Customer',
    totalPrice,
    paid,
    changeAmount,
    isCredit ? 1 : 0,
    creditStatus,
    balance,
    isCredit ? (deadline || null) : null,
    nowLocal(),
    creditStatus === 'paid' ? nowLocal() : null,   // 👈 cash sale o credit na naibayad agad = "paid" ngayon din
  ]
);
    saleId = result.lastInsertRowId;
    finalBalance = balance;
  }

  cartLines.forEach((line) => {
    const label = `${line.product_name} (${line.variant})${line.mode === 'bundle' ? ` - Bundle x${line.unitsPerPick}` : ''}`;
    const unitsConsumed = line.count * line.unitsPerPick;

    db.runSync(
      `INSERT INTO sale_items (sale_id, product_name, price, quantity, subtotal)
       VALUES (?, ?, ?, ?, ?);`,
      [saleId, label, line.unitPrice, line.count, line.unitPrice * line.count]
    );

    // Stock is deducted regardless of payment type — items already left the store.
    db.runSync(`UPDATE products SET stock = stock - ? WHERE id = ?;`, [unitsConsumed, line.variantId]);
  });

 // Build receipt payload BEFORE resetting cart, since we need cartLines
  const receiptPayload = {
    customer_name: customerName || 'Walk-in Customer',
    total: totalPrice,
    amount_paid: paid,
    change: changeAmount,
    is_credit: isCredit ? 1 : 0,
    credit_status: isCredit ? (finalBalance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid') : 'paid',
    balance: finalBalance,
    deadline: finalDeadline,
    dateStr: formatReceiptDate(nowLocal()),
    timeStr: formatReceiptTime(nowLocal()),
    items: cartLines.map((line) => ({
      product_name: `${line.product_name} (${line.variant})${line.mode === 'bundle' ? ` - Bundle x${line.unitsPerPick}` : ''}`,
      price: line.unitPrice,
      quantity: line.count,
      subtotal: line.unitPrice * line.count,
    })),
  };

 loadProducts();
  clearCart();
  setCheckoutVisible(false);
  setCartVisible(false);
  const wasCredit = isCredit;
  const nameForAlert = customerName;
  const shouldPrint = wantReceipt;
  resetCheckoutForm();

  // Ang "Sale Complete" alert ay tatawagin lang PAGKATAPOS mag-print
  // (o pagkatapos mag-cancel ng printing) — hindi bago.
  const showCompletionAlert = () => {
    if (wasCredit) {
      Alert.alert(
        'Added to Credits (Utang) 📋',
        `${nameForAlert}'s total remaining balance: ₱${finalBalance.toFixed(2)}${finalDeadline ? `\nDue: ${finalDeadline}` : ''}\n\nCheck the Credits tab to track payments.`
      );
    } else {
      Alert.alert(
        'Sale Complete! ✅',
        `Change: ₱${changeAmount.toFixed(2)}${nameForAlert ? `\nCustomer: ${nameForAlert}` : ''}`
      );
    }
  };

  if (shouldPrint) {
    handleAutoPrint(receiptPayload, showCompletionAlert);
  } else {
    showCompletionAlert();
  }
};

  // ── Render ───────────────────────────────────────────────────────────

  return (
    <View style={styles.container}>
      {/* Search */}
      <TextInput
        placeholder="Search products, variants, or categories..."
        style={styles.search}
        value={search}
        onChangeText={setSearch}
      />

      {/* Horizontal categories */}
      <View style={styles.categoryBarWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryBar}>
          {categories.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[styles.categoryChip, activeCategory === cat && styles.categoryChipActive]}
              onPress={() => setActiveCategory(cat)}
            >
              <Text style={[styles.categoryChipText, activeCategory === cat && styles.categoryChipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Product list (grouped by product, not raw variant rows) */}
      <FlatList
        data={productGroups}
        keyExtractor={(group) => `${group.category}::${group.product_name}`}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={<Text style={styles.emptyText}>No products found.</Text>}
        renderItem={({ item: group }) => {
          const totalStock = group.variants.reduce((s, v) => s + v.stock, 0);
          const outOfStock = totalStock === 0;
          const countInCart = cartLines
            .filter((l) => group.variants.some((v) => v.id === l.variantId))
            .reduce((s, l) => s + l.count, 0);
          const hasBundle = group.variants.some((v) => v.bundle_price);

          return (
            <TouchableOpacity
              style={[styles.productCard, countInCart > 0 && styles.selectedCard, outOfStock && styles.disabledCard]}
              onPress={() => !outOfStock && openPicker(group)}
              disabled={outOfStock}
            >
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.categoryTag}>{group.category}</Text>
                  <Text style={styles.productName}>{group.product_name}</Text>
                  <Text style={styles.variantCount}>
                    {group.variants.length} variant{group.variants.length !== 1 ? 's' : ''}
                    {hasBundle ? '  ·  bundle available' : ''}
                  </Text>
                  <Text style={[styles.productStock, outOfStock && { color: 'red' }]}>
                    {outOfStock ? 'Out of Stock' : `Total Stock: ${totalStock}`}
                  </Text>
                </View>
                {countInCart > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{countInCart}</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* Floating Cart Button */}
      <TouchableOpacity style={styles.cartBtn} onPress={() => setCartVisible(true)}>
        <Text style={styles.cartIcon}>🛒</Text>
        {totalItems > 0 && (
          <View style={styles.cartBadge}>
            <Text style={styles.cartBadgeText}>{totalItems}</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Variant Picker Modal */}
      <Modal visible={pickerVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {pickerGroup && (
              <>
                <Text style={styles.modalTitle}>{pickerGroup.product_name}</Text>
                <Text style={styles.pickerSubtitle}>Choose Variant</Text>

                <ScrollView style={{ maxHeight: 220 }}>
                  {pickerGroup.variants.map((v) => {
                    const used = stockUsedFor(v.id);
                    const available = v.stock - used;
                    const disabled = available <= 0;
                    return (
                      <TouchableOpacity
                        key={v.id}
                        style={[
                          styles.variantOption,
                          selectedVariantId === v.id && styles.variantOptionActive,
                          disabled && styles.variantOptionDisabled,
                        ]}
                        disabled={disabled}
                        onPress={() => { setSelectedVariantId(v.id); setSelectedMode('piece'); setPickerQty(1); }}
                      >
                        <Text style={styles.radioDot}>{selectedVariantId === v.id ? '●' : '○'}</Text>
                        <Text style={[styles.variantOptionText, disabled && styles.variantOptionTextDisabled]}>
                          {v.variant}
                        </Text>
                        <Text style={styles.variantOptionPrice}>
                          {disabled ? 'Out of stock' : `₱${v.price.toFixed(2)}`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {selectedVariant?.bundle_price && (
                  <>
                    <Text style={styles.pickerSubtitle}>Choose Type</Text>
                    <View style={styles.modeRow}>
                      <TouchableOpacity
                        style={[styles.modeChip, selectedMode === 'piece' && styles.modeChipActive]}
                        onPress={() => { setSelectedMode('piece'); setPickerQty(1); }}
                      >
                        <Text style={[styles.modeChipText, selectedMode === 'piece' && styles.modeChipTextActive]}>
                          Piece — ₱{selectedVariant.price.toFixed(2)}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.modeChip, selectedMode === 'bundle' && styles.modeChipActive]}
                        onPress={() => { setSelectedMode('bundle'); setPickerQty(1); }}
                      >
                        <Text style={[styles.modeChipText, selectedMode === 'bundle' && styles.modeChipTextActive]}>
                          Bundle ({selectedVariant.bundle_quantity} pcs) — ₱{selectedVariant.bundle_price.toFixed(2)}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}

                <Text style={styles.pickerSubtitle}>Quantity</Text>
                <View style={styles.qtyControls}>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => setPickerQty((q) => Math.max(1, q - 1))}>
                    <Text style={styles.qtyBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.qtyDisplay}>{pickerQty}</Text>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => setPickerQty((q) => (q + 1 <= maxPickerQty ? q + 1 : q))}
                  >
                    <Text style={styles.qtyBtnText}>+</Text>
                  </TouchableOpacity>
                  <Text style={styles.stockHint}>
                    {maxPickerQty > 0 ? `${maxPickerQty} available` : 'No stock available'}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.saveBtn, maxPickerQty === 0 && styles.disabledBtn]}
                  onPress={addPickerToCart}
                  disabled={maxPickerQty === 0}
                >
                  <Text style={styles.saveText}>Add to Cart</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={closePicker}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Cart Modal */}
      <Modal visible={cartVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.row}>
              <Text style={styles.modalTitle}>Cart</Text>
              <TouchableOpacity onPress={clearCart}>
                <Text style={{ color: 'red' }}>Clear All</Text>
              </TouchableOpacity>
            </View>

            {cartLines.length === 0 ? (
              <Text style={styles.emptyText}>Cart is empty.</Text>
            ) : (
              <FlatList
                data={cartLines}
                keyExtractor={(item) => item.key}
                renderItem={({ item }) => (
                  <View style={styles.cartItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cartItemName}>{item.product_name}</Text>
                      <Text style={styles.cartItemMeta}>
                        {item.variant}{item.mode === 'bundle' ? ` · Bundle (${item.unitsPerPick} pcs)` : ''}
                      </Text>
                    </View>
                    <Text style={{ marginRight: 10 }}>₱{(item.unitPrice * item.count).toFixed(2)}</Text>
                    <View style={styles.qtyControls}>
                      <TouchableOpacity style={styles.qtyBtn} onPress={() => updateCartQty(item.key, -1)}>
                        <Text style={styles.qtyBtnText}>−</Text>
                      </TouchableOpacity>
                      <Text style={{ marginHorizontal: 8, minWidth: 20, textAlign: 'center' }}>{item.count}</Text>
                      <TouchableOpacity style={styles.qtyBtn} onPress={() => updateCartQty(item.key, 1)}>
                        <Text style={styles.qtyBtnText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              />
            )}

            <View style={styles.divider} />
            <Text style={styles.totalText}>Total: ₱{totalPrice.toFixed(2)}</Text>

            <TouchableOpacity
              style={[styles.checkoutBtn, totalItems === 0 && styles.disabledBtn]}
              onPress={() => { if (totalItems > 0) setCheckoutVisible(true); }}
              disabled={totalItems === 0}
            >
              <Text style={{ color: '#fff', fontWeight: 'bold' }}>Checkout</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCartVisible(false)}>
              <Text style={styles.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Checkout Modal */}
      {/* Checkout Modal */}
<Modal visible={checkoutVisible} animationType="slide" transparent>
  <View style={styles.modalOverlay}>
    <View style={styles.modalContent}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.modalTitle}>Checkout</Text>

<Text style={styles.inputLabel}>
  Customer Name{isCredit ? ' *' : ' (Optional)'}
</Text>
<TextInput
  placeholder="e.g. Juan Dela Cruz"
  placeholderTextColor="#aaa"
  style={styles.input}
  value={customerName}
  onChangeText={(text) => {
    setCustomerName(text);
    setExistingCreditId(null); // typing manually = not necessarily the same tab anymore
    if (isCredit) {
      searchCustomers(text);
      setShowSuggestions(true);
    }
  }}
  onFocus={() => { if (isCredit && customerName.trim()) setShowSuggestions(true); }}
/>

{isCredit && showSuggestions && customerSuggestions.length > 0 && (
  <View style={styles.suggestionBox}>
    {customerSuggestions.map((c) => (
      <TouchableOpacity
        key={c.customer_name}
        style={styles.suggestionItem}
        onPress={() => {
          setCustomerName(c.customer_name);
          setShowSuggestions(false);
          setCustomerSuggestions([]);
          if (c.active_balance > 0) {
            setExistingCreditId(c.active_id);
            setDeadline(c.active_deadline || ''); // gayahin ang dating deadline
          } else {
            setExistingCreditId(null);
          }
        }}
      >
        <Text style={styles.suggestionName}>{c.customer_name}</Text>
        {c.active_balance > 0 ? (
          <Text style={styles.suggestionBalance}>
            May balance na: ₱{c.active_balance.toFixed(2)}
          </Text>
        ) : (
          <Text style={styles.suggestionClear}>Walang unpaid balance</Text>
        )}
      </TouchableOpacity>
    ))}
  </View>
)}

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>Payment Type</Text>
            <Text style={[styles.switchSubLabel, isCredit && styles.switchSubLabelCredit]}>
              {isCredit ? 'On Credit (Utang)' : 'Cash / Full Payment'}
            </Text>
          </View>
          <Switch
            value={isCredit}
            onValueChange={setIsCredit}
            trackColor={{ false: '#d7d7d7', true: '#ffcdd2' }}
            thumbColor={isCredit ? '#e53935' : '#009688'}
          />
        </View>

        {isCredit && (
          <>
            <Text style={styles.inputLabel}>Payment Deadline (Optional)</Text>
            <TextInput
              placeholder="e.g. 07/20/2026"
              placeholderTextColor="#aaa"
              style={styles.input}
              value={deadline}
              onChangeText={setDeadline}
            />
          </>
        )}

        <Text style={styles.totalText}>Total: ₱{totalPrice.toFixed(2)}</Text>

        <Text style={styles.inputLabel}>
          {isCredit ? 'Initial Payment (Optional)' : 'Amount Paid *'}
        </Text>
        <TextInput
          placeholder={isCredit ? 'e.g. 0' : 'Enter amount'}
          placeholderTextColor="#aaa"
          style={styles.input}
          keyboardType="numeric"
          value={amountPaid}
          onChangeText={setAmountPaid}
        />

        {!isCredit && amountPaid !== '' && !isNaN(parseFloat(amountPaid)) && (
          <Text style={{ marginBottom: 10, color: change >= 0 ? '#009688' : 'red', fontWeight: 'bold' }}>
            {change >= 0 ? `Change: ₱${change.toFixed(2)}` : `Short by: ₱${Math.abs(change).toFixed(2)}`}
          </Text>
        )}

        {isCredit && (
          <Text style={styles.creditBalanceText}>
            Remaining Balance (Utang): ₱{creditBalance.toFixed(2)}
          </Text>
        )}

        {/* Print Receipt toggle */}
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>I-print ang Resibo?</Text>
            <Text style={styles.switchSubLabel}>
              {wantReceipt ? 'Awtomatikong magpi-print pagkatapos' : 'Walang i-p-print'}
            </Text>
          </View>
          <Switch
            value={wantReceipt}
            onValueChange={setWantReceipt}
            trackColor={{ false: '#d7d7d7', true: '#b2dfdb' }}
            thumbColor={wantReceipt ? '#009688' : '#999'}
          />
        </View>

        <TouchableOpacity
          style={[styles.saveBtn, isCredit && styles.saveBtnCredit]}
          onPress={completeSale}
        >
          <Text style={styles.saveText}>
            {isCredit ? 'Add to Credits' : 'Complete Sale'}
          </Text>
        </TouchableOpacity>
<TouchableOpacity onPress={() => { setCheckoutVisible(false); setShowSuggestions(false); }}>
  <Text style={styles.cancelText}>Cancel</Text>
</TouchableOpacity>
      </ScrollView>
    </View>
  </View>
</Modal>

      {/* Print Method Chooser (walang connected printer) */}
      <Modal visible={methodModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Paano i-print?</Text>

            <TouchableOpacity style={styles.variantOption} onPress={chooseBluetooth}>
              <Text style={{ fontSize: 20, marginRight: 12 }}>📶</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.variantOptionText}>Bluetooth Printer</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMethodModalVisible(false);
                pendingOnDoneRef.current?.();
                pendingOnDoneRef.current = null;
              }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* USB Printer Picker */}
      <USBPrinterPickerModal
        visible={printerModalVisible}
        onClose={() => {
          setPrinterModalVisible(false);
          pendingOnDoneRef.current?.();
          pendingOnDoneRef.current = null;
        }}
        onConnected={onPrinterConnected}
      />

      {/* Bluetooth Printer Picker */}
      <BluetoothPrinterPickerModal
        visible={bluetoothModalVisible}
        onClose={() => {
          setBluetoothModalVisible(false);
          pendingOnDoneRef.current?.();
          pendingOnDoneRef.current = null;
        }}
        onConnected={onBluetoothConnected}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 15 },
  search: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 10, color: '#111' },
inputLabel: { fontSize: 13, fontWeight: '700', color: '#444', marginBottom: 6, marginTop: 4 },
input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 10, color: '#111', backgroundColor: '#fff' },

switchRow: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  backgroundColor: '#f7f7f7',
  borderRadius: 10,
  paddingVertical: 10,
  paddingHorizontal: 12,
  marginBottom: 12,
},
switchLabel: { fontSize: 13, fontWeight: '700', color: '#444' },
switchSubLabel: { fontSize: 13, color: '#009688', fontWeight: '600', marginTop: 2 },
switchSubLabelCredit: { color: '#e53935' },

suggestionBox: {
  backgroundColor: '#fff',
  borderWidth: 1,
  borderColor: '#e0e0e0',
  borderRadius: 8,
  marginTop: -4,
  marginBottom: 12,
  maxHeight: 160,
  overflow: 'hidden',
},
suggestionItem: {
  paddingVertical: 10,
  paddingHorizontal: 12,
  borderBottomWidth: 1,
  borderBottomColor: '#f0f0f0',
},
suggestionName: { fontSize: 14, fontWeight: '600', color: '#333' },
suggestionBalance: { fontSize: 12, color: '#e53935', marginTop: 2 },
suggestionClear: { fontSize: 12, color: '#009688', marginTop: 2 },
creditBalanceText: { marginBottom: 10, color: '#e53935', fontWeight: 'bold', fontSize: 14 },
saveBtnCredit: { backgroundColor: '#e53935' },
  categoryBarWrap: { marginBottom: 10 },
  categoryBar: { gap: 8, paddingVertical: 2 },
  categoryChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
    marginRight: 8,
  },
  categoryChipActive: { backgroundColor: '#009688' },
  categoryChipText: { color: '#555', fontSize: 13, fontWeight: '600' },
  categoryChipTextActive: { color: '#fff' },

  productCard: { backgroundColor: '#f9f9f9', padding: 15, borderRadius: 10, marginBottom: 10, borderWidth: 1, borderColor: '#eee' },
  selectedCard: { backgroundColor: '#c8e6c9' },
  disabledCard: { backgroundColor: '#eee', opacity: 0.6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  categoryTag: { fontSize: 11, color: '#009688', fontWeight: '700', marginBottom: 2 },
  productName: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  variantCount: { fontSize: 12, color: '#888', marginTop: 3 },
  productStock: { fontSize: 12, color: '#666', marginTop: 3 },

  badge: { backgroundColor: '#009688', borderRadius: 12, minWidth: 24, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontWeight: 'bold' },

  cartBtn: { position: 'absolute', bottom: 100, right: 20, backgroundColor: '#009688', width: 60, height: 60, borderRadius: 30, justifyContent: 'center', alignItems: 'center', elevation: 4 },
  cartIcon: { fontSize: 28, color: '#fff' },
  cartBadge: { position: 'absolute', top: 5, right: 5, backgroundColor: '#ff5252', borderRadius: 10, minWidth: 20, paddingHorizontal: 4, alignItems: 'center' },
  cartBadgeText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 10, width: '85%', maxHeight: '85%' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#009688', marginBottom: 6 },

  pickerSubtitle: { fontSize: 13, fontWeight: '700', color: '#555', marginTop: 12, marginBottom: 8 },

  variantOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginBottom: 6,
    backgroundColor: '#fafafa',
  },
  variantOptionActive: { backgroundColor: '#E0F2F1' },
  variantOptionDisabled: { opacity: 0.4 },
  radioDot: { color: '#009688', fontSize: 16, marginRight: 10 },
  variantOptionText: { flex: 1, fontSize: 14, color: '#333' },
  variantOptionTextDisabled: { color: '#999' },
  variantOptionPrice: { fontSize: 13, color: '#009688', fontWeight: '600' },

  modeRow: { flexDirection: 'row', gap: 8 },
  modeChip: { flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  modeChipActive: { backgroundColor: '#009688', borderColor: '#009688' },
  modeChipText: { fontSize: 12, color: '#555', fontWeight: '600', textAlign: 'center' },
  modeChipTextActive: { color: '#fff' },

  qtyControls: { flexDirection: 'row', alignItems: 'center' },
  qtyBtn: { backgroundColor: '#009688', borderRadius: 6, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  qtyDisplay: { marginHorizontal: 12, fontSize: 16, fontWeight: 'bold', minWidth: 20, textAlign: 'center' },
  stockHint: { marginLeft: 12, fontSize: 12, color: '#888' },

  cartItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eee' },
  cartItemName: { fontSize: 14, fontWeight: 'bold', color: '#333' },
  cartItemMeta: { fontSize: 12, color: '#888', marginTop: 2 },

  divider: { borderTopWidth: 1, borderTopColor: '#eee', marginVertical: 10 },
  totalText: { fontWeight: 'bold', fontSize: 16, marginBottom: 10 },

  checkoutBtn: { backgroundColor: '#009688', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  disabledBtn: { backgroundColor: '#aaa' },

  saveBtn: { backgroundColor: '#009688', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  saveText: { color: '#fff', fontWeight: 'bold' },
  cancelText: { color: '#009688', marginTop: 10, textAlign: 'center' },
  emptyText: { textAlign: 'center', color: '#999', marginVertical: 20 },
});