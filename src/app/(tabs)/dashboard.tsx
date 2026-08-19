import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { backupDatabase, restoreDatabase } from '../../utils/backup';

import { db } from '../../db';

export default function Dashboard() {
const [stats, setStats] = useState({
    revenue: 0,
    sales: 0,
    pendingCredits: 0,
    creditCustomers: 0,
    inventoryValue: 0,
    itemsSold: 0,
  });

  const [todayStats, setTodayStats] = useState({
    revenue: 0,
    sales: 0,
    percentChange: 0,
    salesChange: 0,
  });

  const [topProducts, setTopProducts] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [insights, setInsights] = useState([]);
  const [weeklyRevenue, setWeeklyRevenue] = useState([]); // [{day, total}]

  // ── Store profile (persisted in SQLite, survives logout) ───────────────
  const [storeName, setStoreName] = useState("Sheryl's Store");
  const [storePhoto, setStorePhoto] = useState(null); // local file URI or null

  // ── Settings dropdown ────────────────────────────────────────────────
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [renameVisible, setRenameVisible] = useState(false);
  const [nameInput, setNameInput] = useState('');

  // ── Offline AI assistant (chat) ─────────────────────────────────────
  const [chatVisible, setChatVisible] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([
    {
      role: 'bot',
      text:
        "Hi! Ako si Stockie 🤖, ang offline assistant mo. Pwede mo akong tanungin tungkol sa sales, revenue, low stock, o top products mo ngayon. Walang internet na kailangan!",
    },
  ]);
  const chatScrollRef = useRef(null);

  // ── Real-time clock ──────────────────────────────────────────────────
  const [now, setNow] = useState(new Date());
  const tickRef = useRef(null);

  useEffect(() => {
    tickRef.current = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tickRef.current);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
      loadStoreProfile();
    }, [])
  );

  // ── Store profile persistence ───────────────────────────────────────

 // Keeps `sales` credit columns in sync even if Dashboard loads before POS ever does.
  const ensureSalesCreditColumns = () => {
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
      created_at TEXT DEFAULT (datetime('now')),
      paid_at TEXT
    );`
  );
  const columns = db.getAllSync(`PRAGMA table_info(sales);`);
  const columnNames = columns.map((c) => c.name);
  if (!columnNames.includes('is_credit')) db.execSync(`ALTER TABLE sales ADD COLUMN is_credit INTEGER DEFAULT 0;`);
  if (!columnNames.includes('credit_status')) db.execSync(`ALTER TABLE sales ADD COLUMN credit_status TEXT DEFAULT 'paid';`);
  if (!columnNames.includes('balance')) db.execSync(`ALTER TABLE sales ADD COLUMN balance REAL DEFAULT 0;`);
  if (!columnNames.includes('deadline')) db.execSync(`ALTER TABLE sales ADD COLUMN deadline TEXT;`);
  if (!columnNames.includes('created_at')) db.execSync(`ALTER TABLE sales ADD COLUMN created_at TEXT;`);
  if (!columnNames.includes('paid_at')) db.execSync(`ALTER TABLE sales ADD COLUMN paid_at TEXT;`); // 👈 bago
};

  // Ensures core tables exist even if this screen loads first
// (e.g. fresh install, or after expo prebuild --clean wiped the DB).
const ensureCoreTables = () => {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  db.execSync(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_name TEXT NOT NULL,
      variant TEXT,
      price REAL DEFAULT 0,
      stock INTEGER DEFAULT 0
    );
  `);
};
  const loadStoreProfile = () => {
  ensureCoreTables(); // ← idagdag ito

  const nameRow = db.getFirstSync(`SELECT value FROM app_settings WHERE key='store_name';`);
  const photoRow = db.getFirstSync(`SELECT value FROM app_settings WHERE key='store_photo';`);

  if (nameRow?.value) setStoreName(nameRow.value);
  if (photoRow?.value) setStorePhoto(photoRow.value);
};

  const saveSetting = (key, value) => {
    db.runSync(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value;`,
      [key, value]
    );
  };

  const openRename = () => {
    setSettingsVisible(false);
    setNameInput(storeName);
    setRenameVisible(true);
  };

  const confirmRename = () => {
    if (!nameInput.trim()) {
      Alert.alert('Invalid Name', 'Store name cannot be empty.');
      return;
    }
    setStoreName(nameInput.trim());
    saveSetting('store_name', nameInput.trim());
    setRenameVisible(false);
  };

  const changePhoto = async () => {
    setSettingsVisible(false);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission Needed', 'Please allow photo access to change your store picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
    });

    if (!result.canceled && result.assets?.length > 0) {
      const uri = result.assets[0].uri;
      setStorePhoto(uri);
      saveSetting('store_photo', uri);
    }
  };

  const removePhoto = () => {
    setSettingsVisible(false);
    setStorePhoto(null);
    saveSetting('store_photo', '');
  };

  const [backupBusy, setBackupBusy] = useState(false);

const handleBackup = async () => {
  setSettingsVisible(false);
  setBackupBusy(true);
  try {
    await backupDatabase();
  } catch (e) {
    Alert.alert('Backup Error', e.message || 'Hindi na-backup ang data.');
  } finally {
    setBackupBusy(false);
  }
};

const handleRestore = () => {
  setSettingsVisible(false);
  Alert.alert(
    'I-restore ang Backup?',
    'PAPALITAN nito ang LAHAT ng kasalukuyang data mo (sales, products, atbp.) ng laman ng backup file. Hindi na ito puwedeng bawiin. Sigurado ka ba?',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Oo, i-restore',
        style: 'destructive',
        onPress: async () => {
          setBackupBusy(true);
          try {
            const done = await restoreDatabase();
            setBackupBusy(false);
            if (done) {
              Alert.alert(
                'Successful ang Restore',
                'Kailangan mong isara at buksan ulit ang app para makita ang na-restore na data.'
              );
            }
          } catch (e) {
            setBackupBusy(false);
            Alert.alert('Restore Error', e.message || 'Hindi na-restore ang data.');
          }
        },
      },
    ]
  );
};
  const handleLogout = () => {
    setSettingsVisible(false);
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await clearSession();
            router.replace('/login');
          },
        },
      ]
    );
  };

  // ── Dashboard data ───────────────────────────────────────────────────

  const loadDashboard = () => {
    try {
      ensureCoreTables();
      ensureSalesCreditColumns();
      const revenueResult = db.getFirstSync(
  `SELECT IFNULL(SUM(total),0) AS total 
   FROM sales 
   WHERE is_credit = 0 OR credit_status = 'paid';`   // 👈 hindi kasama ang unpaid/partial utang
);

      const salesResult = db.getFirstSync(
        `SELECT COUNT(*) AS total FROM sales;`
      );

      const itemsSoldResult = db.getFirstSync(
        `SELECT IFNULL(SUM(quantity),0) AS total FROM sale_items;`
      );

      // Inventory value now uses the new schema (price * stock per variant row)
     // Inventory value now uses the new schema (price * stock per variant row)
      const inventoryResult = db.getFirstSync(
        `SELECT IFNULL(SUM(price * stock),0) AS total FROM products;`
      );

      // Pending Credits — total outstanding "utang" that hasn't hit your
      // actual revenue yet (since revenue above only counts amount_paid).
      const pendingCreditsResult = db.getFirstSync(
        `SELECT IFNULL(SUM(balance),0) AS total, COUNT(DISTINCT customer_name) AS customers
         FROM sales
         WHERE is_credit = 1 AND credit_status != 'paid';`
      );

      setStats({
        revenue: Number(revenueResult?.total || 0),
        sales: Number(salesResult?.total || 0),
        pendingCredits: Number(pendingCreditsResult?.total || 0),
        creditCustomers: Number(pendingCreditsResult?.customers || 0),
        inventoryValue: Number(inventoryResult?.total || 0),
        itemsSold: Number(itemsSoldResult?.total || 0),
      });

      // ── Today vs Yesterday ──────────────────────────────────────────

      const todayRevenue = db.getFirstSync(
  `SELECT IFNULL(SUM(total),0) AS total FROM sales
   WHERE (is_credit = 0 AND DATE(created_at) = DATE('now','localtime'))
      OR (is_credit = 1 AND credit_status = 'paid' AND DATE(paid_at) = DATE('now','localtime'));`
);

const yesterdayRevenue = db.getFirstSync(
  `SELECT IFNULL(SUM(total),0) AS total FROM sales
   WHERE (is_credit = 0 AND DATE(created_at) = DATE('now','localtime','-1 day'))
      OR (is_credit = 1 AND credit_status = 'paid' AND DATE(paid_at) = DATE('now','localtime','-1 day'));`
);

      const todaySales = db.getFirstSync(
        `SELECT COUNT(*) AS total FROM sales WHERE DATE(created_at)=DATE('now','localtime');`
      );

      const yesterdaySales = db.getFirstSync(
        `SELECT COUNT(*) AS total FROM sales WHERE DATE(created_at)=DATE('now','localtime','-1 day');`
      );

      const todayRev = Number(todayRevenue?.total || 0);
      const yestRev = Number(yesterdayRevenue?.total || 0);
      const todaySalesCount = Number(todaySales?.total || 0);
      const yestSalesCount = Number(yesterdaySales?.total || 0);

      const revenuePercent = yestRev > 0
        ? ((todayRev - yestRev) / yestRev) * 100
        : 0;

      const salesDiff = todaySalesCount - yestSalesCount;

      setTodayStats({
        revenue: todayRev,
        sales: todaySalesCount,
        percentChange: revenuePercent,
        salesChange: salesDiff,
      });

      // ── Top 5 Best Selling Products (sale_items still uses product_name
      //    text label, set by POS at time of sale — unaffected by the
      //    products table schema change) ─────────────────────────────

      const topProductsResult = db.getAllSync(
        `SELECT product_name, SUM(quantity) AS total_sold
         FROM sale_items
         GROUP BY product_name
         ORDER BY SUM(quantity) DESC
         LIMIT 5;`
      );

      setTopProducts(topProductsResult || []);

      // ── Low Stock Alerts — updated for new schema: products no longer
      //    have a single "name" column, they have product_name + variant.
      //    Show "Product (Variant)" so it's unambiguous which exact
      //    variant is running low. ─────────────────────────────────────

      const lowStockResult = db.getAllSync(
        `SELECT product_name, variant, stock
         FROM products
         WHERE stock <= 5
         ORDER BY stock ASC
         LIMIT 5;`
      );

      setLowStock(lowStockResult || []);

      // ── Recent Transactions ─────────────────────────────────────────

      const recentResult = db.getAllSync(
        `SELECT id, total, created_at FROM sales ORDER BY id DESC LIMIT 5;`
      );

      setRecentTransactions(recentResult || []);

      // ── Weekly Revenue Trend (last 7 days, including days with 0) ───

      const weeklyResult = db.getAllSync(
        `SELECT DATE(created_at) AS day, SUM(total) AS total
         FROM sales
         WHERE DATE(created_at) >= DATE('now','localtime','-6 day')
         GROUP BY DATE(created_at);`
      );

      const weeklyMap = {};
      (weeklyResult || []).forEach((r) => {
        weeklyMap[r.day] = Number(r.total || 0);
      });

      const weekly = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const dayLabel = d.toLocaleDateString('en-PH', { weekday: 'short' });
        weekly.push({ day: dayLabel, total: weeklyMap[key] || 0 });
      }

      setWeeklyRevenue(weekly);

      // ── Smart Business Insights ─────────────────────────────────────

      const generatedInsights = [];

      if (revenuePercent > 0) {
        generatedInsights.push(`📈 Revenue increased by ${revenuePercent.toFixed(1)}% compared to yesterday.`);
      } else if (revenuePercent < 0) {
        generatedInsights.push(`⚠️ Sales dropped by ${Math.abs(revenuePercent).toFixed(1)}%. Consider running a promotion.`);
      }

      if (topProductsResult && topProductsResult.length > 0) {
        generatedInsights.push(`🔥 ${topProductsResult[0].product_name} is your best-selling product.`);
      }

      if (lowStockResult && lowStockResult.length > 0) {
        const urgentItem = lowStockResult[0];
        const label = urgentItem.variant ? `${urgentItem.product_name} (${urgentItem.variant})` : urgentItem.product_name;
        generatedInsights.push(`⚠️ ${label} is running low — only ${urgentItem.stock} left in stock.`);
      }
      if (pendingCreditsResult && Number(pendingCreditsResult.total) > 0) {
        generatedInsights.push(
          `💳 May ₱${Number(pendingCreditsResult.total).toFixed(2)} na pending na utang mula sa ${pendingCreditsResult.customers} customer(s).`
        );
      }

      const totalRevenue = Number(revenueResult?.total || 0);
      const totalSales = Number(salesResult?.total || 0);
      if (totalSales > 0) {
        const avg = totalRevenue / totalSales;
        generatedInsights.push(`💡 Your average order value is ₱${avg.toFixed(2)} per transaction.`);
      }

      setInsights(generatedInsights);

    } catch (err) {
      console.log(err);
    }
  };

  // ── Helpers ─────────────────────────────────────────────────────────────

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  const medalEmoji = (index) => {
    if (index === 0) return '🥇';
    if (index === 1) return '🥈';
    if (index === 2) return '🥉';
    return `${index + 1}.`;
  };

  const trendArrow = todayStats.percentChange >= 0 ? '▲' : '▼';
  const trendColor = todayStats.percentChange >= 0 ? '#4CAF50' : '#F44336';

  const liveDate = now.toLocaleDateString('en-PH', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const liveTime = now.toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const initial = storeName.trim().charAt(0).toUpperCase() || 'S';

  const maxWeeklyRevenue = Math.max(1, ...weeklyRevenue.map((w) => w.total));
  const maxTopProductSold = Math.max(1, ...topProducts.map((p) => p.total_sold));

  // ── Offline "AI" assistant logic ──────────────────────────────────────
  // Simple rule-based responder — runs fully on-device, no network call,
  // using the same dashboard data already loaded above.

  const buildAssistantReply = (rawQuestion) => {
    const q = rawQuestion.toLowerCase();

    if (/(hello|hi|kumusta|kamusta)/.test(q)) {
      return `Kumusta! Paano kita matutulungan? Pwede mo akong tanungin: "magkano benta ngayon", "ano top product", "low stock ba", o "summary".`;
    }

    if (/(revenue|benta|kita).*(ngayon|today)|today.*(revenue|benta)/.test(q)) {
      return `Ang revenue mo ngayon ay ₱${todayStats.revenue.toFixed(2)} galing sa ${todayStats.sales} transaksyon. ${
        todayStats.percentChange >= 0 ? 'Mas mataas' : 'Mas mababa'
      } ito ng ${Math.abs(todayStats.percentChange).toFixed(1)}% kumpara kahapon.`;
    }

    if (/(top|best|pinaka).*(product|benta|paninda)/.test(q)) {
      if (topProducts.length === 0) return 'Wala pa akong nakitang sales data para sa top products.';
      return `Ang pinaka-bestseller mo ngayon ay "${topProducts[0].product_name}" na may ${topProducts[0].total_sold} na naibenta.`;
    }

    if (/(low stock|kulang|paubos|stock)/.test(q)) {
      if (lowStock.length === 0) return 'Maganda balita — walang item na mababa ang stock ngayon! 🎉';
      const list = lowStock
        .map((i) => `${i.product_name}${i.variant ? ` (${i.variant})` : ''} - ${i.stock} left`)
        .join(', ');
      return `May ${lowStock.length} item(s) na mababa na ang stock: ${list}.`;
    }

    if (/(inventory|imbentaryo)/.test(q)) {
      return `Ang kabuuang halaga ng inventory mo ngayon ay ₱${stats.inventoryValue.toFixed(2)}.`;
    }

    if (/(utang|credit|nangungutang)/.test(q)) {
      return stats.pendingCredits > 0
        ? `May kabuuang ₱${stats.pendingCredits.toFixed(2)} na pending na utang mula sa ${stats.creditCustomers} customer(s). Puntahan mo ang Credits tab para makita kung sino-sino.`
        : 'Wala kang kasalukuyang pending na utang. 🎉';
    }

    if (/(profit|kita)/.test(q)) {
      return `Wala pa akong tino-track na exact profit — pero may ₱${stats.pendingCredits.toFixed(2)} kang pending na utang mula sa ${stats.creditCustomers} customer(s). I-check ang Credits tab para makita ang detalye.`;
    }

    if (/(summary|buod|overview)/.test(q)) {
      return `Quick summary: ₱${todayStats.revenue.toFixed(2)} revenue ngayon (${todayStats.sales} sales), all-time revenue ay ₱${stats.revenue.toFixed(
        2
      )}, ${lowStock.length} item(s) ang mababa sa stock, at ₱${stats.pendingCredits.toFixed(2)} ang pending na utang mula sa ${stats.creditCustomers} customer(s).`;
    }

    if (/(transaction|benta|sale).*(huli|recent|latest)/.test(q)) {
      if (recentTransactions.length === 0) return 'Wala pang naitatalang transaksyon.';
      const t = recentTransactions[0];
      return `Ang pinakabagong transaksyon ay #${t.id} na nagkakahalagang ₱${Number(t.total).toFixed(2)}, naitala ng ${formatTime(t.created_at)}.`;
    }

    if (/(thank|salamat)/.test(q)) {
      return 'Walang anuman! Narito lang ako kung kailangan mo ng tulong. 😊';
    }

    return `Hindi ko masyadong naintindihan iyan, pero subukan mong itanong: "magkano benta ngayon", "ano top product", "may low stock ba", o "summary".`;
  };

  const sendChatMessage = () => {
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const userMsg = { role: 'user', text: trimmed };
    const botMsg = { role: 'bot', text: buildAssistantReply(trimmed) };

    setChatMessages((prev) => [...prev, userMsg, botMsg]);
    setChatInput('');

    setTimeout(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <View style={{ flex: 1 }}>
    <ScrollView style={styles.container}>

      {/* Header */}

      <View style={styles.header}>
        <TouchableOpacity style={styles.profileIcon} onPress={() => setSettingsVisible(true)}>
          {storePhoto ? (
            <Image source={{ uri: storePhoto }} style={styles.profileImage} />
          ) : (
            <Text style={styles.logo}>{initial}</Text>
          )}
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <Text style={styles.storeName}>{storeName}</Text>
          <Text style={styles.subtitle}>POS Dashboard</Text>
        </View>

        <TouchableOpacity onPress={() => setSettingsVisible(true)} style={styles.gearBtn}>
          <Text style={styles.gearIcon}>⚙️</Text>
        </TouchableOpacity>
      </View>

      {/* Real-time date/time strip */}

      <View style={styles.clockStrip}>
        <Text style={styles.clockDate}>{liveDate}</Text>
        <Text style={styles.clockTime}>{liveTime}</Text>
      </View>

      {/* Today's Revenue Card */}

      <View style={styles.revenueCard}>
        <Text style={styles.revenueTitle}>Today's Revenue</Text>

        <Text style={styles.revenue}>₱{todayStats.revenue.toFixed(2)}</Text>

        <View style={styles.trendRow}>
          <Text style={[styles.trendBadge, { color: trendColor, borderColor: trendColor }]}>
            {trendArrow} {Math.abs(todayStats.percentChange).toFixed(1)}%
          </Text>
          <Text style={styles.subText}> vs yesterday</Text>
        </View>

        <Text style={styles.subText}>
          {todayStats.sales} transaction{todayStats.sales !== 1 ? 's' : ''} today
          {todayStats.salesChange !== 0
            ? `  (${todayStats.salesChange > 0 ? '+' : ''}${todayStats.salesChange} vs yesterday)`
            : ''}
        </Text>
      </View>

      {/* Overall Revenue Card */}

      <View style={styles.overallCard}>
        <Text style={styles.overallLabel}>All-Time Revenue</Text>
        <Text style={styles.overallValue}>₱{stats.revenue.toFixed(2)}</Text>
        <Text style={styles.overallSub}>{stats.sales} total sale{stats.sales !== 1 ? 's' : ''}</Text>
      </View>

      {/* Business Overview */}

      <Text style={styles.sectionTitle}>Business Overview</Text>

      <View style={styles.grid}>

        <View style={styles.card}>
          <Text style={styles.metric}>{stats.sales}</Text>
          <Text style={styles.label}>Total Sales</Text>
        </View>

        <View style={[styles.card, stats.pendingCredits > 0 && styles.cardCredit]}>
          <Text style={[styles.metric, stats.pendingCredits > 0 && styles.metricCredit]}>
            ₱{stats.pendingCredits.toFixed(2)}
          </Text>
          <Text style={styles.label}>
            Pending Credits (Utang){stats.creditCustomers > 0 ? ` · ${stats.creditCustomers} customer${stats.creditCustomers !== 1 ? 's' : ''}` : ''}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.metric}>₱{stats.inventoryValue.toFixed(2)}</Text>
          <Text style={styles.label}>Inventory Value</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.metric}>{stats.itemsSold}</Text>
          <Text style={styles.label}>Items Sold</Text>
        </View>

      </View>

      {/* Weekly Revenue Chart (simple bar chart, no extra library needed) */}

      <Text style={styles.sectionTitle}>Revenue Trend (Last 7 Days)</Text>
      <View style={styles.chartCard}>
        <View style={styles.chartRow}>
          {weeklyRevenue.map((w, index) => {
            const barHeight = Math.max(4, (w.total / maxWeeklyRevenue) * 110);
            const isToday = index === weeklyRevenue.length - 1;
            return (
              <View key={index} style={styles.barColumn}>
                <Text style={styles.barValue}>
                  {w.total > 0 ? `₱${w.total >= 1000 ? (w.total / 1000).toFixed(1) + 'k' : w.total.toFixed(0)}` : ''}
                </Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { height: barHeight, backgroundColor: isToday ? '#009688' : '#80CBC4' },
                    ]}
                  />
                </View>
                <Text style={[styles.barLabel, isToday && styles.barLabelToday]}>{w.day}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Top Selling Products — now with a horizontal bar visual */}

      {topProducts.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Top Selling Products</Text>
          <View style={styles.listCard}>
            {topProducts.map((item, index) => (
              <View
                key={index}
                style={[styles.productRow, index < topProducts.length - 1 && styles.listRowBorder]}
              >
                <View style={styles.productTopLine}>
                  <Text style={styles.medal}>{medalEmoji(index)}</Text>
                  <Text style={styles.listName} numberOfLines={1}>{item.product_name}</Text>
                  <Text style={styles.listValue}>{item.total_sold} sold</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.max(6, (item.total_sold / maxTopProductSold) * 100)}%` },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Low Stock Alerts */}

      {lowStock.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>⚠️ Low Stock Alerts</Text>
          <View style={styles.listCard}>
            {lowStock.map((item, index) => (
              <View
                key={index}
                style={[styles.listRow, index < lowStock.length - 1 && styles.listRowBorder]}
              >
                <View style={styles.stockDot} />
                <Text style={styles.listName} numberOfLines={1}>
                  {item.product_name}{item.variant ? ` (${item.variant})` : ''}
                </Text>
                <Text style={styles.stockBadge}>
                  {item.stock} left
                </Text>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Business Insights */}

      {insights.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Business Insights</Text>
          <View style={styles.insightsCard}>
            {insights.map((insight, index) => (
              <Text key={index} style={styles.insightText}>{insight}</Text>
            ))}
          </View>
        </>
      )}

      {/* Recent Transactions */}

      {recentTransactions.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Recent Transactions</Text>
          <View style={styles.listCard}>
            {recentTransactions.map((txn, index) => (
              <View
                key={index}
                style={[styles.listRow, index < recentTransactions.length - 1 && styles.listRowBorder]}
              >
                <View>
                  <Text style={styles.txnId}>#{txn.id}</Text>
                  <Text style={styles.txnTime}>{formatTime(txn.created_at)}</Text>
                </View>
                <Text style={styles.txnAmount}>₱{Number(txn.total).toFixed(2)}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      <View style={{ height: 100 }} />

      {/* ── Settings dropdown (profile circle / gear) ───────────────── */}

      <Modal visible={settingsVisible} animationType="fade" transparent>
        <TouchableOpacity
          style={styles.settingsOverlay}
          activeOpacity={1}
          onPress={() => setSettingsVisible(false)}
        >
          <View style={styles.settingsSheet}>

            <View style={styles.settingsHeader}>
              <View style={styles.settingsProfileIcon}>
                {storePhoto ? (
                  <Image source={{ uri: storePhoto }} style={styles.profileImage} />
                ) : (
                  <Text style={styles.logo}>{initial}</Text>
                )}
              </View>
              <View>
                <Text style={styles.settingsStoreName}>{storeName}</Text>
                <Text style={styles.settingsStoreSub}>Store Profile</Text>
              </View>
            </View>

            <View style={styles.settingsDivider} />

            <TouchableOpacity style={styles.settingsRow} onPress={openRename}>
              <Text style={styles.settingsRowIcon}>✏️</Text>
              <Text style={styles.settingsRowText}>Change Store Name</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.settingsRow} onPress={changePhoto}>
              <Text style={styles.settingsRowIcon}>🖼️</Text>
              <Text style={styles.settingsRowText}>Change Profile Picture</Text>
            </TouchableOpacity>

            {storePhoto && (
              <TouchableOpacity style={styles.settingsRow} onPress={removePhoto}>
                <Text style={styles.settingsRowIcon}>🚫</Text>
                <Text style={styles.settingsRowText}>Remove Profile Picture</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.settingsRow} onPress={handleBackup} disabled={backupBusy}>
  <Text style={styles.settingsRowIcon}>💾</Text>
  <Text style={styles.settingsRowText}>
    {backupBusy ? 'Nagba-backup...' : 'I-backup ang Data'}
  </Text>
</TouchableOpacity>

<TouchableOpacity style={styles.settingsRow} onPress={handleRestore} disabled={backupBusy}>
  <Text style={styles.settingsRowIcon}>♻️</Text>
  <Text style={styles.settingsRowText}>I-restore ang Backup</Text>
</TouchableOpacity>

<View style={styles.settingsDivider} />
            <TouchableOpacity style={styles.settingsRow} onPress={handleLogout}>
              <Text style={styles.settingsRowIcon}>🚪</Text>
              <Text style={[styles.settingsRowText, { color: '#F44336' }]}>Logout</Text>
            </TouchableOpacity>

          </View>
        </TouchableOpacity>
      </Modal>

      {/* ── Rename store modal ──────────────────────────────────────── */}

      <Modal visible={renameVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Change Store Name</Text>

            <TextInput
              placeholder="Store Name"
              style={styles.input}
              value={nameInput}
              onChangeText={setNameInput}
              autoFocus
            />

            <TouchableOpacity style={styles.saveBtn} onPress={confirmRename}>
              <Text style={styles.saveText}>Save</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setRenameVisible(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </ScrollView>

      {/* ── Floating offline AI chat button ─────────────────────────── */}

      <TouchableOpacity style={styles.fab} onPress={() => setChatVisible(true)}>
        <Text style={styles.fabIcon}>💬</Text>
      </TouchableOpacity>

      {/* ── Offline AI chat assistant modal ─────────────────────────── */}

      <Modal visible={chatVisible} animationType="slide" transparent>
        <View style={styles.chatOverlay}>
          <View style={styles.chatSheet}>

            <View style={styles.chatHeader}>
              <View style={styles.chatHeaderLeft}>
                <View style={styles.chatBotAvatar}>
                  <Text style={{ fontSize: 18 }}>🤖</Text>
                </View>
                <View>
                  <Text style={styles.chatTitle}>Stockie Assistant</Text>
                  <Text style={styles.chatSubtitle}>Offline · gumagamit ng local data mo</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setChatVisible(false)}>
                <Text style={styles.chatClose}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={chatScrollRef}
              style={styles.chatBody}
              onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
            >
              {chatMessages.map((m, index) => (
                <View
                  key={index}
                  style={[
                    styles.chatBubble,
                    m.role === 'user' ? styles.chatBubbleUser : styles.chatBubbleBot,
                  ]}
                >
                  <Text style={m.role === 'user' ? styles.chatBubbleTextUser : styles.chatBubbleTextBot}>
                    {m.text}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.chatInputRow}>
              <TextInput
                style={styles.chatInput}
                placeholder="Magtanong tungkol sa store mo..."
                value={chatInput}
                onChangeText={setChatInput}
                onSubmitEditing={sendChatMessage}
                returnKeyType="send"
              />
              <TouchableOpacity style={styles.chatSendBtn} onPress={sendChatMessage}>
                <Text style={styles.chatSendText}>➤</Text>
              </TouchableOpacity>
            </View>

          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f6fa',
    padding: 20,
  },

  // ── Header ──

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },

  profileIcon: {
    width: 55,
    height: 55,
    borderRadius: 28,
    backgroundColor: '#009688',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
    elevation: 3,
    overflow: 'hidden',
  },

  profileImage: {
    width: '100%',
    height: '100%',
  },

  logo: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },

  storeName: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#009688',
  },

  subtitle: {
    color: '#888',
    marginTop: 3,
    fontSize: 13,
  },

  gearBtn: {
    padding: 8,
  },

  gearIcon: {
    fontSize: 22,
  },

  // ── Real-time clock strip ──

  clockStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginBottom: 18,
    elevation: 2,
  },

  clockDate: {
    fontSize: 13,
    color: '#555',
    fontWeight: '600',
  },

  clockTime: {
    fontSize: 13,
    color: '#009688',
    fontWeight: 'bold',
    fontVariant: ['tabular-nums'],
  },

  // ── Revenue Cards ──

  revenueCard: {
    backgroundColor: '#009688',
    borderRadius: 18,
    padding: 25,
    marginBottom: 12,
    elevation: 5,
  },

  revenueTitle: {
    color: 'rgba(255,255,255,.8)',
    fontSize: 15,
  },

  revenue: {
    color: '#fff',
    fontSize: 36,
    fontWeight: 'bold',
    marginTop: 8,
  },

  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 4,
  },

  trendBadge: {
    fontSize: 13,
    fontWeight: 'bold',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#fff',
  },

  subText: {
    color: 'rgba(255,255,255,.85)',
    fontSize: 13,
  },

  overallCard: {
    backgroundColor: '#00796B',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 20,
    marginBottom: 25,
    elevation: 3,
  },

  overallLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
  },

  overallValue: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 4,
  },

  overallSub: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    marginTop: 4,
  },

  // ── Section ──

  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 15,
  },

  // ── Grid Cards ──

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 10,
  },

  card: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingVertical: 25,
    paddingHorizontal: 15,
    marginBottom: 15,
    elevation: 3,
  },

  metric: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#009688',
  },

  cardCredit: {
    backgroundColor: '#FFF0EE',
  },

  metricCredit: {
    color: '#F44336',
  },

  label: {
    marginTop: 8,
    color: '#666',
    fontSize: 13,
  },

  // ── Weekly bar chart ──

  chartCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 12,
    marginBottom: 25,
    elevation: 3,
  },

  chartRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },

  barColumn: {
    flex: 1,
    alignItems: 'center',
  },

  barValue: {
    fontSize: 10,
    color: '#009688',
    fontWeight: '600',
    marginBottom: 4,
    height: 14,
  },

  barTrack: {
    height: 110,
    width: 18,
    justifyContent: 'flex-end',
    backgroundColor: '#f0f3f2',
    borderRadius: 6,
    overflow: 'hidden',
  },

  barFill: {
    width: '100%',
    borderRadius: 6,
  },

  barLabel: {
    marginTop: 6,
    fontSize: 11,
    color: '#999',
  },

  barLabelToday: {
    color: '#009688',
    fontWeight: 'bold',
  },

  // ── List Cards ──

  listCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 15,
    marginBottom: 25,
    elevation: 3,
  },

  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },

  listRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },

  // ── Product row with progress bar ──

  productRow: {
    paddingVertical: 12,
  },

  productTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },

  progressTrack: {
    height: 6,
    backgroundColor: '#f0f3f2',
    borderRadius: 3,
    overflow: 'hidden',
  },

  progressFill: {
    height: '100%',
    backgroundColor: '#009688',
    borderRadius: 3,
  },

  medal: {
    fontSize: 20,
    marginRight: 12,
    width: 28,
  },

  listName: {
    flex: 1,
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },

  listValue: {
    fontSize: 13,
    color: '#009688',
    fontWeight: '600',
  },

  stockDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F44336',
    marginRight: 14,
  },

  stockBadge: {
    fontSize: 13,
    color: '#F44336',
    fontWeight: '700',
    backgroundColor: '#FFF0EE',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },

  txnId: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
  },

  txnTime: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },

  txnAmount: {
    marginLeft: 'auto',
    fontSize: 15,
    fontWeight: 'bold',
    color: '#009688',
  },

  // ── Insights ──

  insightsCard: {
    backgroundColor: '#E8F5E9',
    borderRadius: 16,
    padding: 18,
    marginBottom: 10,
    elevation: 2,
    borderLeftWidth: 4,
    borderLeftColor: '#009688',
    gap: 10,
  },

  insightText: {
    fontSize: 14,
    color: '#2E7D52',
    lineHeight: 20,
  },

  // ── Settings dropdown sheet ──

  settingsOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },

  settingsSheet: {
    position: 'absolute',
    top: 75,
    right: 20,
    left: 20,
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingVertical: 12,
    elevation: 8,
  },

  settingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },

  settingsProfileIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#009688',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },

  settingsStoreName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333',
  },

  settingsStoreSub: {
    fontSize: 12,
    color: '#999',
    marginTop: 1,
  },

  settingsDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    marginVertical: 4,
  },

  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 18,
  },

  settingsRowIcon: {
    fontSize: 17,
    marginRight: 14,
    width: 22,
  },

  settingsRowText: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },

  // ── Rename modal ──

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 14, width: '85%' },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#009688', marginBottom: 15 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 10 },
  saveBtn: { backgroundColor: '#009688', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  saveText: { color: '#fff', fontWeight: 'bold' },
  cancelText: { color: '#009688', marginTop: 10, textAlign: 'center' },

  // ── Floating chat button (FAB) ──

  fab: {
    position: 'absolute',
    right: 20,
    bottom: 100,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#009688',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },

  fabIcon: {
    fontSize: 26,
  },

  // ── Offline chat assistant ──

  chatOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'flex-end',
  },

  chatSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '75%',
    paddingBottom: 10,
  },

  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },

  chatHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  chatBotAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E0F2F1',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },

  chatTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333',
  },

  chatSubtitle: {
    fontSize: 11,
    color: '#999',
    marginTop: 1,
  },

  chatClose: {
    fontSize: 18,
    color: '#999',
    paddingHorizontal: 6,
  },

  chatBody: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
  },

  chatBubble: {
    maxWidth: '80%',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 10,
  },

  chatBubbleBot: {
    backgroundColor: '#F1F4F3',
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 4,
  },

  chatBubbleUser: {
    backgroundColor: '#009688',
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },

  chatBubbleTextBot: {
    color: '#333',
    fontSize: 14,
    lineHeight: 19,
  },

  chatBubbleTextUser: {
    color: '#fff',
    fontSize: 14,
    lineHeight: 19,
  },

  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
  },

  chatInput: {
    flex: 1,
    backgroundColor: '#F1F4F3',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    marginRight: 8,
  },

  chatSendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#009688',
    justifyContent: 'center',
    alignItems: 'center',
  },

  chatSendText: {
    color: '#fff',
    fontSize: 16,
  },
});