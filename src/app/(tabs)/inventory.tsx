import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  LayoutAnimation,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

import { db } from '../../db';

// ── Default catalog used by "Import Default Products" ──────────────────────
// Built from the real price list. Items with no listed price (Ice Candy
// sizes, Supot #5/#6, Jumper Bag Tiny, Butter) are left out — add those
// manually with the + button once you have a price for them.
// Edit this object any time to change what gets imported.

const DEFAULT_CATALOG = {
  'Plastic Cup': {
    product: 'Plastic Cup',
    note: '50 pcs / pack',
    variants: [
      { variant: '3 oz', price: 15, stock: 0 },
      { variant: '5 oz', price: 16, stock: 0 },
      { variant: '6 oz', price: 17, stock: 0 },
      { variant: '7 oz', price: 18, stock: 0 },
      { variant: '8 oz', price: 20, stock: 0 },
      { variant: '10 oz', price: 25, stock: 0 },
      { variant: '12 oz', price: 26, stock: 0 },
      { variant: '16 oz', price: 36, stock: 0 },
    ],
  },
  'Paper Cup': {
    product: 'Paper Cup',
    note: '50 pcs / pack',
    variants: [
      { variant: '6 oz', price: 50, stock: 0 },
      { variant: '8 oz', price: 60, stock: 0 },
    ],
  },
  'Paper Bowl': {
    product: 'Paper Bowl',
    note: '50 pcs / pack',
    variants: [
      { variant: '220 cc', price: 55, stock: 0 },
      { variant: '260 cc', price: 65, stock: 0 },
      { variant: '360 cc', price: 75, stock: 0 },
      { variant: '390 cc', price: 85, stock: 0 },
      { variant: '520 cc', price: 95, stock: 0 },
    ],
  },
  'Sando Bag': {
    product: 'Sando Bag',
    variants: [
      { variant: 'Jr Mini', price: 25, stock: 0, bundle_price: 240, bundle_quantity: 10 },
      { variant: 'Jr Tiny', price: 35, stock: 0, bundle_price: 340, bundle_quantity: 10 },
      { variant: 'Jr Medium', price: 55, stock: 0, bundle_price: 540, bundle_quantity: 10 },
      { variant: 'Jr XL', price: 105, stock: 0, bundle_price: 1000, bundle_quantity: 10 },
      { variant: 'Calypso XL', price: 85, stock: 0, bundle_price: 840, bundle_quantity: 10 },
    ],
  },
  'Quality Bag': {
    product: 'Quality Bag',
    note: '10 pcs / pack',
    variants: [
      { variant: 'Mini', price: 14, stock: 0, bundle_price: 130, bundle_quantity: 10 },
      { variant: 'Tiny', price: 24, stock: 0, bundle_price: 230, bundle_quantity: 10 },
      { variant: 'Medium', price: 37, stock: 0, bundle_price: 370, bundle_quantity: 10 },
      { variant: 'Large', price: 65, stock: 0, bundle_price: 640, bundle_quantity: 10 },
    ],
  },
  'Jumper Bag': {
    product: 'Jumper Bag',
    note: '10 pcs / pack',
    variants: [
      { variant: 'Mini', price: 25, stock: 0, bundle_price: 240, bundle_quantity: 10 },
      { variant: 'Medium', price: 55, stock: 0, bundle_price: 540, bundle_quantity: 10 },
    ],
  },
  'Plastic Roll Bag': {
    product: 'Plastic Roll Bag',
    note: '5 pcs / pack',
    variants: [
      { variant: '8x11 White Horse', price: 27, stock: 0, bundle_price: 130, bundle_quantity: 5 },
      { variant: '8x11 Quality', price: 27, stock: 0, bundle_price: 130, bundle_quantity: 5 },
      { variant: '8x11 OK', price: 22, stock: 0, bundle_price: 100, bundle_quantity: 5 },
    ],
  },
  'Ice Bag': {
    product: 'Ice Bag',
    note: '5 pcs / pack',
    variants: [
      { variant: '4x11 White Horse', price: 25, stock: 0, bundle_price: 120, bundle_quantity: 5 },
      { variant: '4x11 Shure', price: 27, stock: 0, bundle_price: 130, bundle_quantity: 5 },
      { variant: '5x10 Patok', price: 35, stock: 0, bundle_price: 170, bundle_quantity: 5 },
    ],
  },
  'Coolers': {
    product: 'Coolers',
    variants: [
      { variant: 'Regular', price: 15, stock: 0, bundle_price: 75, bundle_quantity: 5 },
    ],
  },
  'Rolex': {
    product: 'Rolex',
    note: '10 pcs / pack',
    variants: [
      { variant: '5x11', price: 20, stock: 0, bundle_price: 200, bundle_quantity: 10 },
      { variant: '7x14', price: 38, stock: 0, bundle_price: 380, bundle_quantity: 10 },
      { variant: 'Purity Blue 6x12', price: 30, stock: 0, bundle_price: 300, bundle_quantity: 10 },
      { variant: 'Calypso 9x15', price: 25, stock: 0, bundle_price: 250, bundle_quantity: 10 },
      { variant: 'Quality 10x15', price: 27, stock: 0 },
    ],
  },
  'Plastic (Misc)': {
    product: 'Plastic Burger',
    note: '100 pcs / pack',
    variants: [
      { variant: 'Regular', price: 25, stock: 0 },
    ],
  },
  'Plastic Hotdog': {
    product: 'Plastic Hotdog',
    note: '100 pcs / pack',
    variants: [
      { variant: 'Regular', price: 25, stock: 0 },
    ],
  },
  'Plastic Footlong': {
    product: 'Plastic Footlong',
    note: '100 pcs / pack',
    variants: [
      { variant: 'Regular', price: 80, stock: 0 },
    ],
  },
  'Plastic Milktea': {
    product: 'Plastic Milktea',
    note: '100 pcs / pack',
    variants: [
      { variant: 'Single', price: 60, stock: 0 },
      { variant: 'Double', price: 120, stock: 0 },
    ],
  },
  'Paper Plate': {
    product: 'Paper Plate',
    variants: [
      { variant: 'Regular (20 pcs)', price: 27, stock: 0 },
      { variant: 'Mini (40 pcs)', price: 25, stock: 0 },
      { variant: 'Kikiam Small (40 pcs)', price: 20, stock: 0 },
      { variant: 'Kikiam Medium (40 pcs)', price: 25, stock: 0 },
      { variant: 'Footlong (40 pcs)', price: 28, stock: 0 },
      { variant: 'Square (40 pcs)', price: 25, stock: 0 },
    ],
  },
  'Supot Paper Bag': {
    product: 'Supot Paper Bag',
    note: '100 pcs / pack',
    variants: [
      { variant: '#1', price: 35, stock: 0 },
      { variant: '#2', price: 40, stock: 0 },
      { variant: '#3', price: 50, stock: 0 },
      { variant: '#4', price: 60, stock: 0 },
    ],
  },
  'Mahabang Plastic': {
    product: 'Mahabang Plastic',
    note: 'Bundle 20 pcs',
    variants: [
      { variant: 'Jr', price: 40, stock: 0, bundle_price: 40, bundle_quantity: 20 },
      { variant: 'Goldentop', price: 40, stock: 0, bundle_price: 40, bundle_quantity: 20 },
      { variant: 'OK', price: 30, stock: 0, bundle_price: 30, bundle_quantity: 20 },
    ],
  },
  'Spoon': {
    product: 'Spoon',
    variants: [
      { variant: '1/4', price: 27, stock: 0 },
      { variant: '1/2', price: 55, stock: 0 },
      { variant: '1 kg', price: 110, stock: 0 },
    ],
  },
  'Fork': {
    product: 'Fork',
    variants: [
      { variant: '1/4', price: 27, stock: 0 },
      { variant: '1/2', price: 55, stock: 0 },
      { variant: '1 kg', price: 110, stock: 0 },
    ],
  },
  'Peanut Jar': {
    product: 'Peanut Jar',
    variants: [
      { variant: 'Small', price: 6, stock: 0 },
      { variant: 'Medium', price: 7, stock: 0 },
      { variant: 'Large', price: 8, stock: 0 },
    ],
  },
  'Tub RE': {
    product: 'Tub RE',
    variants: [
      { variant: '500 (10 pcs)', price: 55, stock: 0 },
      { variant: '750 (10 pcs)', price: 65, stock: 0 },
      { variant: '1000 (10 pcs)', price: 75, stock: 0 },
      { variant: '3200 (1 pc)', price: 45, stock: 0 },
      { variant: '5000 (1 pc)', price: 55, stock: 0 },
    ],
  },
  'RO': {
    product: 'RO',
    note: '10 pcs / pack',
    variants: [
      { variant: '250', price: 40, stock: 0 },
      { variant: '450', price: 50, stock: 0 },
      { variant: '750', price: 65, stock: 0 },
      { variant: '1000', price: 75, stock: 0 },
    ],
  },
  'Aluminum Tray': {
    product: 'Aluminum Tray',
    variants: [
      { variant: 'Small', price: 35, stock: 0 },
      { variant: 'Medium', price: 45, stock: 0 },
      { variant: 'Large', price: 55, stock: 0 },
      { variant: 'XL', price: 65, stock: 0 },
    ],
  },
  'Uling': {
    product: 'Uling',
    variants: [
      { variant: 'Pack', price: 20, stock: 0 },
    ],
  },
  'Sugar': {
    product: 'Sugar White',
    variants: [
      { variant: '1 kg', price: 82, stock: 0 },
      { variant: '1/2 kg', price: 42, stock: 0 },
      { variant: '1/4 kg', price: 22, stock: 0 },
    ],
  },
  'Sugar Wash': {
    product: 'Sugar Wash',
    variants: [
      { variant: '1 kg', price: 77, stock: 0 },
      { variant: '1/2 kg', price: 39, stock: 0 },
      { variant: '1/4 kg', price: 20, stock: 0 },
    ],
  },
  'Sugar Brown': {
    product: 'Sugar Brown',
    variants: [
      { variant: '1 kg', price: 80, stock: 0 },
      { variant: '1/2 kg', price: 40, stock: 0 },
      { variant: '1/4 kg', price: 20, stock: 0 },
    ],
  },
  'Sugar Negro': {
    product: 'Sugar Negro',
    variants: [
      { variant: '1 kg', price: 80, stock: 0 },
    ],
  },
  'Straw': {
    product: 'Straw',
    note: '100 pcs / pack',
    variants: [
      { variant: 'Softdrinks', price: 17, stock: 0 },
      { variant: 'Milktea', price: 85, stock: 0 },
      { variant: 'Bending', price: 35, stock: 0 },
    ],
  },
  'Milktea Cup': {
    product: 'Milktea Cup',
    note: '50 pcs / pack',
    variants: [
      { variant: '8 oz', price: 45, stock: 0 },
      { variant: '12 oz', price: 65, stock: 0 },
      { variant: '16 oz', price: 85, stock: 0 },
      { variant: '22 oz', price: 105, stock: 0 },
    ],
  },
  'Lid': {
    product: 'Dome Lid',
    variants: [
      { variant: '50 pcs', price: 55, stock: 0 },
      { variant: '100 pcs', price: 110, stock: 0 },
    ],
  },
  'Flat Lid': {
    product: 'Flat Lid',
    variants: [
      { variant: '50 pcs', price: 55, stock: 0 },
      { variant: '100 pcs', price: 110, stock: 0 },
    ],
  },
  'Tissue': {
    product: 'Tissue',
    variants: [
      { variant: 'Towel (pack)', price: 45, stock: 0 },
      { variant: 'Pre-cut (pack)', price: 55, stock: 0 },
      { variant: 'Roll Kami (pack)', price: 130, stock: 0 },
      { variant: 'Facial Small', price: 10, stock: 0 },
      { variant: 'Facial Medium', price: 20, stock: 0 },
    ],
  },
  'Palamig': {
    product: 'Palamig',
    variants: [
      { variant: 'Tasty Sagot Gulaman', price: 115, stock: 0 },
      { variant: 'Tasty Pineapple', price: 115, stock: 0 },
      { variant: 'Tasty Cucumber', price: 145, stock: 0 },
      { variant: 'Tasty Blue Lemonade', price: 140, stock: 0 },
      { variant: 'Tasty Red Tea', price: 130, stock: 0 },
      { variant: 'Tasty Lemon Iced Tea', price: 130, stock: 0 },
      { variant: 'Injoy Melon', price: 135, stock: 0 },
      { variant: 'Chemag Black Gulaman', price: 105, stock: 0 },
    ],
  },
  'Aluminum Foil': {
    product: 'Aluminum Foil',
    variants: [
      { variant: '5m', price: 25, stock: 0 },
      { variant: '8m', price: 35, stock: 0 },
      { variant: 'Jumbo', price: 310, stock: 0 },
    ],
  },
  'Cling Wrap': {
    product: 'Cling Wrap',
    variants: [
      { variant: '8m', price: 35, stock: 0 },
      { variant: 'Jumbo', price: 310, stock: 0 },
    ],
  },
  'Bilao': {
    product: 'Bilao',
    variants: [
      { variant: '10', price: 15, stock: 0 },
      { variant: '12', price: 20, stock: 0 },
      { variant: '14', price: 25, stock: 0 },
      { variant: '16', price: 35, stock: 0 },
      { variant: '18', price: 40, stock: 0 },
    ],
  },
  'Styro': {
    product: 'Styro Plate',
    variants: [
      { variant: '1 pc', price: 2, stock: 0, bundle_price: 145, bundle_quantity: 1 },
    ],
  },
  'Styro Spag': {
    product: 'Styro Spag',
    variants: [
      { variant: '1 pc', price: 2, stock: 0, bundle_price: 125, bundle_quantity: 1 },
    ],
  },
  'Styro Bowl': {
    product: 'Styro Bowl',
    variants: [
      { variant: '1 pc', price: 2, stock: 0 },
      { variant: '50 pcs', price: 90, stock: 0, bundle_price: 180, bundle_quantity: 50 },
    ],
  },
  'Noodle Box': {
    product: 'Noodle Box',
    variants: [
      { variant: 'Regular', price: 3, stock: 0, bundle_price: 220, bundle_quantity: 1 },
      { variant: '2 Division', price: 3, stock: 0, bundle_price: 290, bundle_quantity: 1 },
      { variant: '3 Division', price: 3, stock: 0, bundle_price: 290, bundle_quantity: 1 },
    ],
  },
  'Asin': {
    product: 'Asin',
    variants: [
      { variant: '1 kg', price: 30, stock: 0 },
      { variant: '1/2 kg', price: 15, stock: 0 },
    ],
  },
  'Paminta': {
    product: 'Paminta',
    variants: [
      { variant: '1/4 Pino', price: 100, stock: 0 },
    ],
  },
  'Mantika': {
    product: 'Mantika',
    variants: [
      { variant: '1L', price: 100, stock: 0 },
      { variant: '500ml', price: 50, stock: 0 },
    ],
  },
  'Seasonings': {
    product: 'Betsin',
    variants: [
      { variant: 'Small', price: 5, stock: 0, bundle_price: 65, bundle_quantity: 1 },
    ],
  },
  'Magic Sarap': {
    product: 'Magic Sarap',
    variants: [
      { variant: 'Pack', price: 5, stock: 0, bundle_price: 65, bundle_quantity: 1 },
    ],
  },
  'Achuete Powder': {
    product: 'Achuete Powder',
    variants: [
      { variant: '1 pc', price: 25, stock: 0 },
    ],
  },
  'Mamacita Oyster': {
    product: 'Mamacita Oyster',
    variants: [
      { variant: 'Small', price: 10, stock: 0 },
    ],
  },
  'Cheesemix Powder': {
    product: 'Cheesemix Powder',
    variants: [
      { variant: 'Small', price: 15, stock: 0 },
    ],
  },
  'Injoy Cheese Powder': {
    product: 'Injoy Cheese Powder',
    variants: [
      { variant: '1 pc', price: 14, stock: 0 },
    ],
  },
  'Mr Gulaman': {
    product: 'Mr Gulaman',
    variants: [
      { variant: '1 pc', price: 20, stock: 0 },
    ],
  },
  'Pancit': {
    product: 'Pancit',
    variants: [
      { variant: 'Komeya Bihon', price: 40, stock: 0 },
      { variant: 'Red Lanter', price: 55, stock: 0 },
      { variant: 'Canton', price: 60, stock: 0 },
    ],
  },
  'Elbow Macaroni': {
    product: 'Elbow Macaroni Ideal',
    variants: [
      { variant: '1/2', price: 40, stock: 0 },
      { variant: '1/4', price: 20, stock: 0 },
    ],
  },
  'Flour': {
    product: 'Flour',
    variants: [
      { variant: 'R1 Glutenous (pack)', price: 50, stock: 0 },
      { variant: 'Kings Rise (pack)', price: 45, stock: 0 },
      { variant: 'Harina 1kg', price: 40, stock: 0 },
      { variant: 'Harina 1/2kg', price: 10, stock: 0 },
      { variant: 'Corn Starch 1kg', price: 60, stock: 0 },
      { variant: 'Corn Starch 1/2kg', price: 30, stock: 0 },
      { variant: 'Corn Starch 1/4kg', price: 15, stock: 0 },
      { variant: 'All Purpose Flour 1kg', price: 65, stock: 0 },
      { variant: 'All Purpose Flour 1/2kg', price: 35, stock: 0 },
      { variant: 'Cassava Flour 1kg', price: 60, stock: 0 },
    ],
  },
  'Others (Dry Goods)': {
    product: 'Fried Garlic',
    variants: [
      { variant: 'Per kg', price: 150, stock: 0 },
      { variant: 'Small pack', price: 20, stock: 0 },
    ],
  },
  'Sago': {
    product: 'Sago',
    variants: [
      { variant: 'Small', price: 20, stock: 0 },
      { variant: 'Big', price: 20, stock: 0 },
    ],
  },
  'Sesame Seed': {
    product: 'Sesame Seed',
    variants: [
      { variant: '1/4 kg', price: 65, stock: 0 },
      { variant: 'Small pack', price: 20, stock: 0 },
    ],
  },
  'Popcorn': {
    product: 'Popcorn',
    variants: [
      { variant: 'Pack', price: 20, stock: 0 },
    ],
  },
  'Malagkit Rice': {
    product: 'Malagkit Rice',
    variants: [
      { variant: 'Per kg', price: 65, stock: 0 },
    ],
  },
  'Mani': {
    product: 'Mani',
    variants: [
      { variant: '1 kg', price: 120, stock: 0 },
      { variant: '1/2 kg', price: 60, stock: 0 },
      { variant: '1/4 kg', price: 30, stock: 0 },
    ],
  },
  'Ice Cream': {
    product: 'Ice Cream',
    variants: [
      { variant: 'Cone Jumbo', price: 30, stock: 0 },
      { variant: 'Cone Regular', price: 25, stock: 0 },
      { variant: 'Mini Cup', price: 20, stock: 0 },
      { variant: 'Sundae Cup', price: 25, stock: 0 },
      { variant: 'Cream Cup', price: 20, stock: 0 },
      { variant: 'Cream Bar', price: 20, stock: 0 },
      { variant: 'Pinipig', price: 25, stock: 0 },
      { variant: 'Ice Pop', price: 10, stock: 0 },
      { variant: 'Fruity Lolly', price: 13, stock: 0 },
      { variant: 'Dairy Cream Big', price: 75, stock: 0 },
      { variant: 'Dairy Cream Small', price: 50, stock: 0 },
    ],
  },
};

export default function Inventory() {
  const [products, setProducts] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [expandedCategories, setExpandedCategories] = useState({});

  // Sort keys: name_asc | name_desc | stock_asc | stock_desc | price_asc | price_desc | category
  const [sortBy, setSortBy] = useState('name_asc');
  const [sortMenuVisible, setSortMenuVisible] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [currentId, setCurrentId] = useState(null);

  const [category, setCategory] = useState('');
const [categorySuggestions, setCategorySuggestions] = useState([]);
const [showCategorySuggestions, setShowCategorySuggestions] = useState(false);
  const [productName, setProductName] = useState('');
  const [variant, setVariant] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [bundlePrice, setBundlePrice] = useState('');
  const [bundleQty, setBundleQty] = useState('');

  // Auto-refresh inventory every time tab is focused
  useFocusEffect(
    useCallback(() => {
      loadProducts();
    }, [])
  );

  // ── Schema ─────────────────────────────────────────────────────────────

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

  const loadProducts = () => {
    ensureSchema();
    const rows = db.getAllSync(
      `SELECT * FROM products ORDER BY category ASC, product_name ASC, variant ASC;`
    );
    setProducts(rows);
    // Low stock alert/toast on load has been removed — low stock items are
    // still flagged visually in the list (orange/red highlight) and counted
    // in the summary bar above.
  };

  // ── Save / Delete ──────────────────────────────────────────────────────
  // Note: editing a row here lets you rename its product_name, category,
  // or variant label freely — these are just text columns, so renaming
  // a default-imported product (e.g. "Plastic Cup" → "Plastic Cup (Big Brand)")
  // is fully supported through the normal Edit (✏️) action.

  const saveProduct = () => {
    if (!category.trim() || !productName.trim() || !variant.trim() || !price || !stock) {
      Alert.alert('Incomplete', 'Please fill in category, product name, variant, price, and stock.');
      return;
    }
    if (isNaN(parseFloat(price)) || isNaN(parseInt(stock))) {
      Alert.alert('Invalid Input', 'Price and stock must be valid numbers.');
      return;
    }
    if (parseFloat(price) < 0 || parseInt(stock) < 0) {
      Alert.alert('Invalid Input', 'Price and stock cannot be negative.');
      return;
    }

    const bundlePriceVal = bundlePrice ? parseFloat(bundlePrice) : null;
    const bundleQtyVal = bundleQty ? parseInt(bundleQty) : null;

    if (editMode && currentId) {
      db.runSync(
        `UPDATE products
         SET category=?, product_name=?, variant=?, price=?, stock=?, bundle_price=?, bundle_quantity=?
         WHERE id=?;`,
        [category.trim(), productName.trim(), variant.trim(), parseFloat(price), parseInt(stock), bundlePriceVal, bundleQtyVal, currentId]
      );
    } else {
      db.runSync(
        `INSERT INTO products (category, product_name, variant, price, stock, bundle_price, bundle_quantity)
         VALUES (?, ?, ?, ?, ?, ?, ?);`,
        [category.trim(), productName.trim(), variant.trim(), parseFloat(price), parseInt(stock), bundlePriceVal, bundleQtyVal]
      );
    }

    loadProducts();
    resetForm();
  };

  const confirmDelete = (item) => {
    Alert.alert(
      'Delete Variant',
      `Are you sure you want to delete "${item.product_name} - ${item.variant}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            db.runSync('DELETE FROM products WHERE id=?;', [item.id]);
            loadProducts();
          },
        },
      ]
    );
  };

  const openEdit = (item) => {
    setEditMode(true);
    setCurrentId(item.id);
    setCategory(item.category || '');
    setProductName(item.product_name || '');
    setVariant(item.variant || '');
    setPrice(item.price?.toString() || '');
    setStock(item.stock?.toString() || '');
    setBundlePrice(item.bundle_price ? item.bundle_price.toString() : '');
    setBundleQty(item.bundle_quantity ? item.bundle_quantity.toString() : '');
    setModalVisible(true);
  };

  const resetForm = () => {
  setModalVisible(false);
  setEditMode(false);
  setCurrentId(null);
  setCategory('');
  setCategorySuggestions([]);
  setShowCategorySuggestions(false);
    setProductName('');
    setVariant('');
    setPrice('');
    setStock('');
    setBundlePrice('');
    setBundleQty('');
  };

  // ── Import default products (no duplicates) ───────────────────────────

  const importDefaults = () => {
    ensureSchema();

    let inserted = 0;
    let skipped = 0;

    Object.entries(DEFAULT_CATALOG).forEach(([categoryName, group]) => {
      group.variants.forEach((v) => {
        const existing = db.getFirstSync(
          `SELECT id FROM products WHERE category=? AND product_name=? AND variant=?;`,
          [categoryName, group.product, v.variant]
        );

        if (existing) {
          skipped += 1;
          return;
        }

        db.runSync(
          `INSERT INTO products (category, product_name, variant, price, stock, bundle_price, bundle_quantity)
           VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            categoryName,
            group.product,
            v.variant,
            v.price,
            v.stock,
            v.bundle_price ?? null,
            v.bundle_quantity ?? null,
          ]
        );
        inserted += 1;
      });
    });

    loadProducts();
    Alert.alert(
      'Import Complete',
      `${inserted} variant${inserted !== 1 ? 's' : ''} added.${skipped > 0 ? ` ${skipped} already existed and were skipped.` : ''}`
    );
  };

  // ── Grouping, search, and sort ─────────────────────────────────────────

  const toggleCategory = (cat) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const matchesSearch = (item) => {
    if (!searchText.trim()) return true;
    const q = searchText.toLowerCase();
    return (
      item.product_name?.toLowerCase().includes(q) ||
      item.variant?.toLowerCase().includes(q) ||
      item.category?.toLowerCase().includes(q)
    );
  };

  const filtered = products.filter(matchesSearch);

  // Supports: name_asc, name_desc, stock_asc, stock_desc, price_asc, price_desc, category
  const sortVariants = (list) => {
    const sorted = [...list];
    switch (sortBy) {
      case 'name_asc':
        sorted.sort((a, b) => (a.product_name + a.variant).localeCompare(b.product_name + b.variant));
        break;
      case 'name_desc':
        sorted.sort((a, b) => (b.product_name + b.variant).localeCompare(a.product_name + a.variant));
        break;
      case 'stock_asc':
        sorted.sort((a, b) => a.stock - b.stock);
        break;
      case 'stock_desc':
        sorted.sort((a, b) => b.stock - a.stock);
        break;
      case 'price_asc':
        sorted.sort((a, b) => a.price - b.price);
        break;
      case 'price_desc':
        sorted.sort((a, b) => b.price - a.price);
        break;
      case 'category':
        sorted.sort((a, b) => (a.category || '').localeCompare(b.category || ''));
        break;
      default:
        break;
    }
    return sorted;
  };

  const categoryGroups = {};
  filtered.forEach((item) => {
    const cat = item.category || 'Uncategorized';
    if (!categoryGroups[cat]) categoryGroups[cat] = [];
    categoryGroups[cat].push(item);
  });

  let categoryList = Object.entries(categoryGroups).map(([cat, items]) => ({
    category: cat,
    items: sortVariants(items),
  }));

  switch (sortBy) {
    case 'name_asc':
      categoryList.sort((a, b) => a.category.localeCompare(b.category));
      break;
    case 'name_desc':
      categoryList.sort((a, b) => b.category.localeCompare(a.category));
      break;
    case 'stock_asc':
      categoryList.sort((a, b) => {
        const aMin = Math.min(...a.items.map((i) => i.stock));
        const bMin = Math.min(...b.items.map((i) => i.stock));
        return aMin - bMin;
      });
      break;
    case 'stock_desc':
      categoryList.sort((a, b) => {
        const aMax = Math.max(...a.items.map((i) => i.stock));
        const bMax = Math.max(...b.items.map((i) => i.stock));
        return bMax - aMax;
      });
      break;
    case 'price_asc':
      categoryList.sort((a, b) => {
        const aMin = Math.min(...a.items.map((i) => i.price));
        const bMin = Math.min(...b.items.map((i) => i.price));
        return aMin - bMin;
      });
      break;
    case 'price_desc':
      categoryList.sort((a, b) => {
        const aMax = Math.max(...a.items.map((i) => i.price));
        const bMax = Math.max(...b.items.map((i) => i.price));
        return bMax - aMax;
      });
      break;
    case 'category':
      categoryList.sort((a, b) => a.category.localeCompare(b.category));
      break;
    default:
      break;
  }

  const isSearching = searchText.trim().length > 0;

  const sortLabels = {
    name_asc: 'Name (A → Z)',
    name_desc: 'Name (Z → A)',
    stock_asc: 'Stock (Low → High)',
    stock_desc: 'Stock (High → Low)',
    price_asc: 'Price (Low → High)',
    price_desc: 'Price (High → Low)',
    category: 'Category (A → Z)',
  };

  // Hide the Import Default Products button once the store already has
  // any products — importing again is still possible via this same
  // function (it's duplicate-safe), but the button only needs to be
  // visible for a brand-new, empty inventory.
  const showImportButton = products.length === 0;

  // ── Render helpers ──────────────────────────────────────────────────────
const getUniqueCategories = () => {
  const set = new Set(products.map((p) => p.category).filter(Boolean));
  return Array.from(set).sort();
};

const searchCategorySuggestions = (text) => {
  if (!text.trim()) {
    setCategorySuggestions([]);
    return;
  }
  const q = text.toLowerCase();
  const matches = getUniqueCategories().filter((c) => c.toLowerCase().includes(q));
  setCategorySuggestions(matches);
};
  const renderVariantRow = (item, showCategory = false) => (
    <View
      key={item.id}
      style={[
        styles.variantRow,
        item.stock === 0 && styles.outOfStockRow,
        item.stock > 0 && item.stock <= 5 && styles.lowStockRow,
      ]}
    >
      <View style={{ flex: 1 }}>
        {showCategory && (
          <Text style={styles.variantCategoryTag}>{item.category} · {item.product_name}</Text>
        )}
        <Text style={styles.variantName}>{item.variant}</Text>

        <View style={styles.priceRow}>
          <Text style={styles.variantPrice}>₱{item.price?.toFixed(2)}</Text>
          {item.bundle_price && (
            <Text style={styles.bundleTag}>
              Bundle: ₱{item.bundle_price.toFixed(2)} / {item.bundle_quantity} pcs
            </Text>
          )}
        </View>

        <Text
          style={[
            styles.stockText,
            item.stock === 0 && styles.stockTextOut,
            item.stock > 0 && item.stock <= 5 && styles.stockTextLow,
          ]}
        >
          {item.stock === 0 ? '❌ Out of Stock' : `Stock: ${item.stock}${item.stock <= 5 ? ' ⚠️' : ''}`}
        </Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(item)}>
          <Text style={styles.actionText}>✏️</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => confirmDelete(item)}>
          <Text style={styles.actionText}>🗑️</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Search */}
      <Text style={styles.fieldLabel}>Search</Text>
      <TextInput
        placeholder="Search products, variants, or categories..."
        placeholderTextColor="#000"
        style={styles.search}
        value={searchText}
        onChangeText={setSearchText}
      />

      {/* Summary + Sort bar */}
      <View style={styles.summaryBar}>
        <View>
          <Text style={styles.summaryText}>Total Variants: {products.length}</Text>
          <Text style={[styles.summaryText, { color: '#E53935' }]}>
            Low Stock: {products.filter((p) => p.stock <= 5).length}
          </Text>
        </View>

        <TouchableOpacity style={styles.sortBtn} onPress={() => setSortMenuVisible(true)}>
          <Text style={styles.sortBtnText}>⇅ {sortLabels[sortBy]}</Text>
        </TouchableOpacity>
      </View>

      {/* Import Default Products — only shown while inventory is empty */}
      {showImportButton && (
        <TouchableOpacity style={styles.importBtn} onPress={importDefaults}>
          <Text style={styles.importBtnText}>⬇️ Import Default Products</Text>
        </TouchableOpacity>
      )}

      {/* List */}
      {isSearching ? (
        <FlatList
          data={sortVariants(filtered)}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListEmptyComponent={<Text style={styles.emptyText}>No products found.</Text>}
          renderItem={({ item }) => (
            <View style={styles.searchResultCard}>{renderVariantRow(item, true)}</View>
          )}
        />
      ) : (
        <FlatList
          data={categoryList}
          keyExtractor={(group) => group.category}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListEmptyComponent={<Text style={styles.emptyText}>No products yet. Try importing defaults.</Text>}
          renderItem={({ item: group }) => {
            const expanded = !!expandedCategories[group.category];
            const lowCount = group.items.filter((i) => i.stock <= 5).length;

            return (
              <View style={styles.categoryCard}>
                <TouchableOpacity style={styles.categoryHeader} onPress={() => toggleCategory(group.category)}>
                  <Text style={styles.categoryIcon}>📦</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.categoryTitle}>{group.category}</Text>
                    <Text style={styles.categorySubtitle}>
                      {group.items.length} Variant{group.items.length !== 1 ? 's' : ''}
                      {lowCount > 0 ? `  ·  ${lowCount} low stock` : ''}
                    </Text>
                  </View>
                  <Text style={styles.chevron}>{expanded ? '▼' : '▶'}</Text>
                </TouchableOpacity>

                {expanded && (
                  <View style={styles.variantList}>
                    {group.items.map((item) => renderVariantRow(item))}
                  </View>
                )}
              </View>
            );
          }}
        />
      )}

      {/* Add Button */}
      <TouchableOpacity style={styles.addBtn} onPress={() => { setEditMode(false); setModalVisible(true); }}>
        <Text style={styles.addText}>+</Text>
      </TouchableOpacity>

      {/* Sort Menu */}
      <Modal visible={sortMenuVisible} animationType="fade" transparent>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSortMenuVisible(false)}>
          <View style={styles.sortMenu}>
            <Text style={styles.sortMenuTitle}>Sort By</Text>
            {Object.entries(sortLabels).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[styles.sortOption, sortBy === key && styles.sortOptionActive]}
                onPress={() => { setSortBy(key); setSortMenuVisible(false); }}
              >
                <Text style={[styles.sortOptionText, sortBy === key && styles.sortOptionTextActive]}>
                  {label}
                </Text>
                {sortBy === key && <Text style={styles.sortCheck}>✓</Text>}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Add / Edit Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{editMode ? 'Edit Variant' : 'Add Product Variant'}</Text>

            <Text style={styles.fieldLabel}>Category</Text>
            <Text style={styles.fieldLabel}>Category</Text>
<TextInput
  placeholder="e.g. Plastic Cup"
  placeholderTextColor="#000"
  style={styles.input}
  value={category}
  onChangeText={(text) => {
    setCategory(text);
    searchCategorySuggestions(text);
    setShowCategorySuggestions(true);
  }}
  onFocus={() => {
    if (category.trim()) {
      searchCategorySuggestions(category);
      setShowCategorySuggestions(true);
    }
  }}
/>

{showCategorySuggestions && categorySuggestions.length > 0 && (
  <View style={styles.categorySuggestionBox}>
    {categorySuggestions.map((cat) => (
      <TouchableOpacity
        key={cat}
        style={styles.categorySuggestionItem}
        onPress={() => {
          setCategory(cat);
          setShowCategorySuggestions(false);
          setCategorySuggestions([]);
        }}
      >
        <Text style={styles.categorySuggestionText}>{cat}</Text>
      </TouchableOpacity>
    ))}
  </View>
)}

            <Text style={styles.fieldLabel}>Product Name</Text>
            <TextInput
              placeholder="e.g. Plastic Cup"
              placeholderTextColor="#000"
              style={styles.input}
              value={productName}
              onChangeText={setProductName}
            />

            <Text style={styles.fieldLabel}>Variant</Text>
            <TextInput
              placeholder="e.g. 8 oz"
              placeholderTextColor="#000"
              style={styles.input}
              value={variant}
              onChangeText={setVariant}
            />

            <Text style={styles.fieldLabel}>Price</Text>
            <TextInput
              placeholder="e.g. 19.00"
              placeholderTextColor="#000"
              style={styles.input}
              keyboardType="numeric"
              value={price}
              onChangeText={setPrice}
            />

            <Text style={styles.fieldLabel}>Stock Quantity</Text>
            <TextInput
              placeholder="e.g. 100"
              placeholderTextColor="#000"
              style={styles.input}
              keyboardType="numeric"
              value={stock}
              onChangeText={setStock}
            />

            <Text style={styles.optionalLabel}>Optional Bundle Pricing</Text>

            <Text style={styles.fieldLabel}>Bundle Price</Text>
            <TextInput
              placeholder="e.g. 240"
              placeholderTextColor="#000"
              style={styles.input}
              keyboardType="numeric"
              value={bundlePrice}
              onChangeText={setBundlePrice}
            />

            <Text style={styles.fieldLabel}>Bundle Quantity</Text>
            <TextInput
              placeholder="e.g. 10"
              placeholderTextColor="#000"
              style={styles.input}
              keyboardType="numeric"
              value={bundleQty}
              onChangeText={setBundleQty}
            />

            <TouchableOpacity style={styles.saveBtn} onPress={saveProduct}>
              <Text style={styles.saveText}>{editMode ? 'Update Variant' : 'Add Variant'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={resetForm}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 15 },

  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#555',
    marginBottom: 4,
    marginLeft: 2,
  },

  categorySuggestionBox: {
  backgroundColor: '#fff',
  borderWidth: 1,
  borderColor: '#e0e0e0',
  borderRadius: 8,
  marginTop: -4,
  marginBottom: 10,
  maxHeight: 150,
  overflow: 'hidden',
},
categorySuggestionItem: {
  paddingVertical: 10,
  paddingHorizontal: 12,
  borderBottomWidth: 1,
  borderBottomColor: '#f0f0f0',
},
categorySuggestionText: {
  fontSize: 14,
  color: '#333',
},
  search: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    fontSize: 14,
    color: '#000',
  },

  summaryBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 4 },
  summaryText: { fontSize: 13, color: '#555', fontWeight: '600' },

  sortBtn: { backgroundColor: '#E0F2F1', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  sortBtnText: { color: '#00796B', fontWeight: '700', fontSize: 12 },

  importBtn: {
    backgroundColor: '#009688',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 12,
    elevation: 2,
  },
  importBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },

  categoryCard: {
    backgroundColor: '#fafafa',
    borderRadius: 14,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#eee',
  },

  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },

  categoryIcon: { fontSize: 22, marginRight: 12 },
  categoryTitle: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  categorySubtitle: { fontSize: 12, color: '#888', marginTop: 2 },
  chevron: { fontSize: 14, color: '#009688', marginLeft: 8 },

  variantList: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
  },

  variantRow: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#eee',
  },

  lowStockRow: { backgroundColor: '#fff8e1', borderLeftWidth: 4, borderLeftColor: 'orange' },
  outOfStockRow: { backgroundColor: '#fff3f3', borderLeftWidth: 4, borderLeftColor: 'red' },

  variantCategoryTag: { fontSize: 11, color: '#009688', fontWeight: '700', marginBottom: 2 },
  variantName: { fontSize: 15, fontWeight: 'bold', color: '#333' },

  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 4, gap: 8 },
  variantPrice: { fontSize: 14, color: '#009688', fontWeight: '600' },
  bundleTag: { fontSize: 11, color: '#7B5E00', backgroundColor: '#FFF3CD', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },

  stockText: { fontSize: 12, color: '#666', marginTop: 4 },
  stockTextOut: { color: 'red', fontWeight: 'bold' },
  stockTextLow: { color: 'orange' },

  searchResultCard: { marginBottom: 8 },

  actions: { flexDirection: 'row' },
  actionBtn: { marginLeft: 10, padding: 4 },
  actionText: { fontSize: 18 },

  addBtn: {
    position: 'absolute',
    bottom: 100,
    right: 20,
    backgroundColor: '#009688',
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  addText: { fontSize: 28, color: '#fff', fontWeight: 'bold' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' },

  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 14, width: '85%', maxHeight: '85%' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#009688', marginBottom: 15 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 10, color: '#000' },
  optionalLabel: { fontSize: 12, color: '#999', marginBottom: 6, marginTop: 4 },
  saveBtn: { backgroundColor: '#009688', padding: 12, borderRadius: 8, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: 'bold' },
  cancelText: { color: '#009688', marginTop: 10, textAlign: 'center' },
  emptyText: { textAlign: 'center', color: '#999', marginVertical: 20 },

  sortMenu: { backgroundColor: '#fff', borderRadius: 14, width: '75%', padding: 16, maxHeight: '70%' },
  sortMenuTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  sortOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  sortOptionActive: { backgroundColor: '#E0F2F1', borderRadius: 8, paddingHorizontal: 8 },
  sortOptionText: { fontSize: 14, color: '#333' },
  sortOptionTextActive: { color: '#009688', fontWeight: 'bold' },
  sortCheck: { color: '#009688', fontWeight: 'bold' },
});