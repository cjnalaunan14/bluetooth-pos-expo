import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal,
  ScrollView,
  StyleSheet,
  Text, TextInput, TouchableOpacity, View
} from 'react-native';

import BluetoothPrinterPickerModal from '../../components/BluetoothPrinterPickerModal';
import USBPrinterPickerModal from '../../components/USBPrinterPickerModal';
import { printReceiptBluetooth, reconnectSavedBluetoothPrinter } from '../../utils/bluetoothPrinter';
import { printReceipt, reconnectSavedPrinter } from '../../utils/usbPrinter';

import { db } from '../../db';

// Setup tables once
db.execSync(`
  CREATE TABLE IF NOT EXISTS sales (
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
  );
  CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER,
    product_name TEXT,
    price REAL,
    quantity INTEGER,
    subtotal REAL,
    FOREIGN KEY (sale_id) REFERENCES sales(id)
  );
`);

// Backfill credit columns in case this table already existed from an older
// version of the app (before Credits/Utang tracking was added).
const _salesColumns = db.getAllSync(`PRAGMA table_info(sales);`).map((c) => c.name);
if (!_salesColumns.includes('is_credit')) db.execSync(`ALTER TABLE sales ADD COLUMN is_credit INTEGER DEFAULT 0;`);
if (!_salesColumns.includes('credit_status')) db.execSync(`ALTER TABLE sales ADD COLUMN credit_status TEXT DEFAULT 'paid';`);
if (!_salesColumns.includes('balance')) db.execSync(`ALTER TABLE sales ADD COLUMN balance REAL DEFAULT 0;`);
if (!_salesColumns.includes('deadline')) db.execSync(`ALTER TABLE sales ADD COLUMN deadline TEXT;`);

export { db }; // i-import ito sa POS.js para mag-save ng sale

// ---- Shop info shown sa resibo. Palitan ayon sa negosyo mo. ----
const SHOP_INFO = {
  name: "SHIRLEY'S STORE",
  address: '',
  footer: '',
};

export default function History() {
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('All'); // 'All' | 'Cash' | 'Credit'
  const [selectedSale, setSelectedSale] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);

  // Printer state
  const [printerModalVisible, setPrinterModalVisible] = useState(false); // USB picker
  const [bluetoothModalVisible, setBluetoothModalVisible] = useState(false); // Bluetooth picker
  const [methodModalVisible, setMethodModalVisible] = useState(false); // "USB or Bluetooth?" chooser
  const [printing, setPrinting] = useState(false);
  const [pendingPrintSale, setPendingPrintSale] = useState(null);
  const [pendingMethod, setPendingMethod] = useState(null); // 'usb' | 'bluetooth'
  const [todayRevenue, setTodayRevenue] = useState(0);

  useFocusEffect(
    useCallback(() => {
      loadSales();
    }, [])
  );

  const loadSales = () => {
    // 1. Load lahat ng sales
    const rows = db.getAllSync(`SELECT * FROM sales ORDER BY created_at DESC;`);
    setSales(rows);

    // 2. Query para sa Today's Revenue
    const result = db.getFirstSync(
      `SELECT IFNULL(SUM(total),0) AS total FROM sales
       WHERE (is_credit = 0 AND DATE(created_at) = DATE('now','localtime'))
          OR (is_credit = 1 AND credit_status = 'paid' AND DATE(paid_at) = DATE('now','localtime'));`
    );

    // Siguraduhin na makuha ang value ng 'total'
    setTodayRevenue(result ? result.total : 0);
  };

  const openSaleDetail = (sale) => {
    const items = db.getAllSync('SELECT * FROM sale_items WHERE sale_id = ?;', [sale.id]);
    setSelectedSale({ ...sale, items });
    setModalVisible(true);
  };

  const filteredSales = sales.filter(s => {
    const q = search.toLowerCase();
    const matchesSearch =
      (s.customer_name && s.customer_name.toLowerCase().includes(q)) ||
      s.total.toString().includes(q) ||
      s.created_at.includes(q);

    const matchesPaymentFilter =
      paymentFilter === 'All' ||
      (paymentFilter === 'Credit' && s.is_credit === 1) ||
      (paymentFilter === 'Cash' && s.is_credit !== 1);

    return matchesSearch && matchesPaymentFilter;
  });

  const totalRevenue = sales.reduce((sum, s) => sum + s.total, 0);

  const formatDate = (str) => {
    const d = new Date(str);
    return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatTime = (str) => {
    const d = new Date(str);
    return d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  // Group sales by date
  const groupedSales = filteredSales.reduce((groups, sale) => {
    const date = formatDate(sale.created_at);
    if (!groups[date]) groups[date] = [];
    groups[date].push(sale);
    return groups;
  }, {});

  const groupedArray = Object.entries(groupedSales).map(([date, items]) => ({
    date,
    items,
    dayTotal: items.reduce((sum, s) => sum + s.total, 0)
  }));

  // ---- Print Receipt logic ----

  const doPrint = async (sale, method = 'usb') => {
    try {
      setPrinting(true);
      const payload = {
        ...sale,
        dateStr: formatDate(sale.created_at),
        timeStr: formatTime(sale.created_at),
      };

      if (method === 'bluetooth') {
        await printReceiptBluetooth(payload, SHOP_INFO);
      } else {
        await printReceipt(payload, SHOP_INFO);
      }

      Alert.alert('Success', 'Na-print na ang resibo!');
    } catch (e) {
      Alert.alert(
        'Print Error',
        method === 'bluetooth'
          ? 'Hindi na-print. I-check ang Bluetooth connection ng printer mo.'
          : 'Hindi na-print. I-check ang USB/OTG connection ng printer mo.'
      );
    } finally {
      setPrinting(false);
    }
  };

  // Instead of jumping straight into USB, show a small chooser so the
  // cashier can pick USB or Bluetooth as a fallback if USB/OTG isn't working.
  const handlePrintPress = () => {
    if (!selectedSale) return;
    setMethodModalVisible(true);
  };

  const chooseUsb = async () => {
    setMethodModalVisible(false);
    setPendingMethod('usb');
    setPrinting(true);
    const reconnected = await reconnectSavedPrinter();
    setPrinting(false);

    if (reconnected) {
      await doPrint(selectedSale, 'usb');
    } else {
      setPendingPrintSale(selectedSale);
      setPrinterModalVisible(true);
    }
  };

  const chooseBluetooth = async () => {
    setMethodModalVisible(false);
    setPendingMethod('bluetooth');
    setPrinting(true);
    const reconnected = await reconnectSavedBluetoothPrinter();
    setPrinting(false);

    if (reconnected) {
      await doPrint(selectedSale, 'bluetooth');
    } else {
      setPendingPrintSale(selectedSale);
      setBluetoothModalVisible(true);
    }
  };

  const onPrinterConnected = async () => {
    if (pendingPrintSale) {
      await doPrint(pendingPrintSale, 'usb');
      setPendingPrintSale(null);
    }
  };

  const onBluetoothConnected = async () => {
    if (pendingPrintSale) {
      await doPrint(pendingPrintSale, 'bluetooth');
      setPendingPrintSale(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header Summary */}
      <View style={styles.summaryCard}>

        {/* Dagdag na line para sa Today's Revenue */}
        <View>
          <Text style={[styles.summaryLabel, { fontSize: 15 }]}>Today's Collection</Text>
          <Text style={[styles.summaryAmount, { fontSize: 30 }]}>₱{todayRevenue.toFixed(2)}</Text>
        </View>

        <Text style={styles.summaryCount}>{sales.length} total transactions</Text>
      </View>

      {/* Search */}
      <View style={styles.searchBox}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          placeholder="Search by item, customer, or payment..."
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholderTextColor="#aaa"
        />
      </View>

      {/* Payment type filter */}
      <View style={styles.filterBarWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterBar}>
          {['All', 'Cash', 'Credit'].map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, paymentFilter === f && styles.filterChipActive]}
              onPress={() => setPaymentFilter(f)}
            >
              <Text style={[styles.filterChipText, paymentFilter === f && styles.filterChipTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {/* List */}
      {groupedArray.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>🧾</Text>
          <Text style={styles.emptyText}>No history yet.</Text>
          <Text style={styles.emptySubtext}>Completed sales will appear here.</Text>
        </View>
      ) : (
        <FlatList
          data={groupedArray}
          keyExtractor={(item) => item.date}
          renderItem={({ item: group }) => (
            <View style={styles.group}>
              {/* Date Header */}
              <View style={styles.dateHeader}>
                <Text style={styles.dateText}>{group.date}</Text>
                <Text style={styles.dateTotalText}>₱{group.dayTotal.toFixed(2)}</Text>
              </View>

              {/* Sales under this date */}
              {group.items.map(sale => (
                <TouchableOpacity
                  key={sale.id}
                  style={styles.saleCard}
                  onPress={() => openSaleDetail(sale)}
                >
                  <View style={styles.saleRow}>
                    <View style={styles.saleLeft}>
                      <Text style={styles.saleCustomer}>
                        {sale.customer_name ? sale.customer_name : 'Walk-in Customer'}
                      </Text>
                      <Text style={styles.saleTime}>{formatTime(sale.created_at)}</Text>
                    </View>
                    <View style={styles.saleRight}>
                      <Text style={styles.saleAmount}>₱{sale.total.toFixed(2)}</Text>
                      <Text style={styles.salePaid}>Paid ₱{sale.amount_paid.toFixed(2)}</Text>
                      {sale.is_credit === 1 && (
                        <View style={[styles.creditBadge, sale.credit_status === 'paid' ? styles.creditBadgePaid : styles.creditBadgeUnpaid]}>
                          <Text style={styles.creditBadgeText}>
                            {sale.credit_status === 'paid' ? 'UTANG • PAID' : `UTANG • ₱${sale.balance.toFixed(2)} left`}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        />
      )}

      {/* Sale Detail Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selectedSale && (
              <>
                <Text style={styles.modalTitle}>Receipt</Text>

                <View style={styles.receiptHeader}>
                  <Text style={styles.receiptCustomer}>
                    👤 {selectedSale.customer_name || 'Walk-in Customer'}
                  </Text>
                  <Text style={styles.receiptDate}>
                    {formatDate(selectedSale.created_at)} • {formatTime(selectedSale.created_at)}
                  </Text>
                </View>

                <View style={styles.divider} />

                {/* Items — pangalan sa taas, tapos qty x unit price sa
                    kaliwa at subtotal sa kanan sa ibaba. Dati'y hindi
                    ipinapakita ang unit price kaya mukhang kulang; at
                    isang row lang dati kaya naiipit ang mahabang pangalan
                    ng qty/subtotal. */}
                {selectedSale.items.map((item, index) => (
                  <View key={index} style={styles.receiptItem}>
                    <Text style={styles.receiptItemName}>{item.product_name}</Text>
                    <View style={styles.receiptItemRow}>
                      <Text style={styles.receiptItemQty}>
                        {item.quantity} x ₱{Number(item.price).toFixed(2)}
                      </Text>
                      <Text style={styles.receiptItemSubtotal}>
                        ₱{Number(item.subtotal).toFixed(2)}
                      </Text>
                    </View>
                  </View>
                ))}

                <View style={styles.divider} />

                {/* Totals */}
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Total</Text>
                  <Text style={styles.receiptValue}>₱{selectedSale.total.toFixed(2)}</Text>
                </View>
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Amount Paid</Text>
                  <Text style={styles.receiptValue}>₱{selectedSale.amount_paid.toFixed(2)}</Text>
                </View>
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Change</Text>
                  <Text style={[styles.receiptValue, { color: '#009688' }]}>
                    ₱{selectedSale.change.toFixed(2)}
                  </Text>
                </View>
                {selectedSale.is_credit === 1 && (
                  <>
                    <View style={styles.divider} />
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Payment Type</Text>
                      <Text style={[styles.receiptValue, { color: '#e53935' }]}>On Credit (Utang)</Text>
                    </View>
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Balance</Text>
                      <Text style={[styles.receiptValue, { color: selectedSale.balance > 0 ? '#e53935' : '#009688' }]}>
                        ₱{selectedSale.balance.toFixed(2)}
                      </Text>
                    </View>
                    {selectedSale.deadline ? (
                      <View style={styles.receiptRow}>
                        <Text style={styles.receiptLabel}>Deadline</Text>
                        <Text style={styles.receiptValue}>{selectedSale.deadline}</Text>
                      </View>
                    ) : null}
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Status</Text>
                      <Text style={[styles.receiptValue, { color: selectedSale.credit_status === 'paid' ? '#009688' : '#e53935' }]}>
                        {selectedSale.credit_status.toUpperCase()}
                      </Text>
                    </View>
                  </>
                )}
                {/* Print Receipt Button */}
                <TouchableOpacity
                  style={styles.printBtn}
                  onPress={handlePrintPress}
                  disabled={printing}
                >
                  {printing ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.printBtnText}>🖨️ Print Receipt</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity style={styles.closeBtn} onPress={() => setModalVisible(false)}>
                  <Text style={styles.closeBtnText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Print Method Chooser (USB or Bluetooth) */}
      <Modal visible={methodModalVisible} animationType="fade" transparent>
        <View style={styles.methodOverlay}>
          <View style={styles.methodSheet}>
            <Text style={styles.methodTitle}>Paano i-print?</Text>

            <TouchableOpacity style={styles.methodOption} onPress={chooseUsb}>
              <Text style={styles.methodOptionIcon}>🔌</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.methodOptionTitle}>USB / OTG Printer</Text>
                <Text style={styles.methodOptionSub}>Konektado sa charging port</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.methodOption} onPress={chooseBluetooth}>
              <Text style={styles.methodOptionIcon}>📶</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.methodOptionTitle}>Bluetooth Printer</Text>
                <Text style={styles.methodOptionSub}>Kapag hindi gumagana ang USB/OTG</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.methodCancel} onPress={() => setMethodModalVisible(false)}>
              <Text style={styles.methodCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Printer Picker Modal (USB) */}
      <USBPrinterPickerModal
        visible={printerModalVisible}
        onClose={() => setPrinterModalVisible(false)}
        onConnected={onPrinterConnected}
      />

      {/* Printer Picker Modal (Bluetooth) */}
      <BluetoothPrinterPickerModal
        visible={bluetoothModalVisible}
        onClose={() => setBluetoothModalVisible(false)}
        onConnected={onBluetoothConnected}
      />
    </View>
  );
}


const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5', padding: 15 },

  summaryCard: {
    backgroundColor: '#009688', borderRadius: 12, padding: 18,
    marginBottom: 15, alignItems: 'center'
  },
  summaryLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
  summaryAmount: { color: '#fff', fontSize: 32, fontWeight: 'bold', marginVertical: 4 },
  summaryCount: { color: 'rgba(255,255,255,0.7)', fontSize: 13 },

  searchBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 12,
    marginBottom: 12, borderWidth: 1, borderColor: '#e0e0e0'
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: '#333' },

  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 80 },
  emptyIcon: { fontSize: 48, marginBottom: 10 },
  emptyText: { fontSize: 18, fontWeight: 'bold', color: '#555' },
  emptySubtext: { fontSize: 13, color: '#aaa', marginTop: 4 },

  group: { marginBottom: 10 },
  dateHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 6, paddingHorizontal: 4, marginBottom: 4
  },
  dateText: { fontSize: 13, fontWeight: 'bold', color: '#009688' },
  dateTotalText: { fontSize: 13, fontWeight: 'bold', color: '#555' },

  saleCard: {
    backgroundColor: '#fff', borderRadius: 10, padding: 14,
    marginBottom: 8, elevation: 1
  },
  saleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  saleLeft: { flex: 1 },
  saleCustomer: { fontSize: 15, fontWeight: '600', color: '#333' },
  saleTime: { fontSize: 12, color: '#aaa', marginTop: 2 },
  saleRight: { alignItems: 'flex-end' },
  saleAmount: { fontSize: 16, fontWeight: 'bold', color: '#009688' },
  salePaid: { fontSize: 12, color: '#aaa', marginTop: 2 },
  filterBarWrap: { marginBottom: 12 },
  filterBar: { gap: 8 },
  filterChip: { paddingVertical: 7, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e0e0e0', marginRight: 8 },
  filterChipActive: { backgroundColor: '#009688', borderColor: '#009688' },
  filterChipText: { color: '#555', fontSize: 13, fontWeight: '600' },
  filterChipTextActive: { color: '#fff' },

  creditBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  creditBadgeUnpaid: { backgroundColor: '#FFF0EE' },
  creditBadgePaid: { backgroundColor: '#E0F2F1' },
  creditBadgeText: { fontSize: 10, fontWeight: '700', color: '#e53935' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  modalContent: {
    backgroundColor: '#fff', padding: 20, borderRadius: 14,
    width: '88%', maxHeight: '80%'
  },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#009688', marginBottom: 12, textAlign: 'center' },

  receiptHeader: { alignItems: 'center', marginBottom: 10 },
  receiptCustomer: { fontSize: 15, fontWeight: '600', color: '#333' },
  receiptDate: { fontSize: 12, color: '#aaa', marginTop: 2 },

  divider: { borderTopWidth: 1, borderTopColor: '#eee', marginVertical: 10 },

  // ---- Item block: pangalan sa taas (full width, nagwa-wrap kung
  // mahaba), tapos qty x unit price (kaliwa) at subtotal (kanan) sa
  // ibaba. Ito na yung dahilan kung bakit hindi na naiipit ang mahabang
  // product name, at makikita na ngayon ang unit price. ----
  receiptItem: { marginBottom: 8 },
  receiptItemName: { fontSize: 14, color: '#333', fontWeight: '500', marginBottom: 2 },
  receiptItemRow: { flexDirection: 'row', justifyContent: 'space-between' },
  receiptItemQty: { fontSize: 13, color: '#888' },
  receiptItemSubtotal: { fontSize: 14, fontWeight: '600', color: '#333' },

  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  receiptLabel: { fontSize: 14, color: '#888' },
  receiptValue: { fontSize: 14, fontWeight: 'bold', color: '#333' },

  printBtn: {
    backgroundColor: '#00796b', borderRadius: 8,
    padding: 12, alignItems: 'center', marginTop: 14
  },
  printBtnText: { color: '#fff', fontWeight: 'bold' },

  closeBtn: {
    backgroundColor: '#f0f0f0', borderRadius: 8,
    padding: 12, alignItems: 'center', marginTop: 10
  },
  closeBtnText: { color: '#555', fontWeight: 'bold' },

  methodOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  methodSheet: { backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '85%' },
  methodTitle: { fontSize: 17, fontWeight: 'bold', color: '#009688', marginBottom: 14, textAlign: 'center' },
  methodOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f7f7f7',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  methodOptionIcon: { fontSize: 24, marginRight: 12 },
  methodOptionTitle: { fontSize: 14, fontWeight: '700', color: '#333' },
  methodOptionSub: { fontSize: 12, color: '#888', marginTop: 2 },
  methodCancel: { alignItems: 'center', paddingVertical: 10, marginTop: 4 },
  methodCancelText: { color: '#009688', fontWeight: '600' }
});