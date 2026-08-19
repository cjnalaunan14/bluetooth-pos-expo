import Ionicons from '@expo/vector-icons/Ionicons';
import { useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { db } from '../../db';


const SORT_OPTIONS = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'deadline', label: 'Deadline: Soonest' },
];

const FILTER_OPTIONS = ['All', 'Unpaid', 'Partial', 'Paid'];

export default function Credits() {
  const [credits, setCredits] = useState([]);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('newest');
  const [filter, setFilter] = useState('Unpaid');

  const [selected, setSelected] = useState(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [paymentInput, setPaymentInput] = useState('');

  const segments = useSegments();

  useEffect(() => {
    if (segments.includes('(tabs)') && segments.includes('credits')) {
      loadCredits();
    }
  }, [segments]);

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
        created_at TEXT DEFAULT (datetime('now'))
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

  const loadCredits = () => {
    ensureSalesSchema();
    const rows = db.getAllSync(`SELECT * FROM sales WHERE is_credit = 1 ORDER BY created_at DESC;`);
    setCredits(rows);
  };

  const isOverdue = (item) => {
    if (!item.deadline || item.credit_status === 'paid') return false;
    const parsed = new Date(item.deadline);
    if (isNaN(parsed.getTime())) return false;
    return parsed < new Date(new Date().toDateString());
  };

  const matchesSearch = (item) => {
    if (!search.trim()) return true;
    return item.customer_name?.toLowerCase().includes(search.toLowerCase());
  };

  const matchesFilter = (item) => {
    if (filter === 'All') return true;
    return item.credit_status.toLowerCase() === filter.toLowerCase();
  };

  const sortedCredits = [...credits]
    .filter(matchesSearch)
    .filter(matchesFilter)
    .sort((a, b) => {
      if (sortKey === 'newest') return new Date(b.created_at) - new Date(a.created_at);
      if (sortKey === 'oldest') return new Date(a.created_at) - new Date(b.created_at);
      if (sortKey === 'deadline') {
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline) - new Date(b.deadline);
      }
      return 0;
    });

  const openDetail = (item) => {
    setSelected(item);
    setPaymentInput('');
    setDetailVisible(true);
  };

  const closeDetail = () => {
    setDetailVisible(false);
    setSelected(null);
    setPaymentInput('');
  };

  const addPayment = () => {
    if (!selected) return;
    const payment = parseFloat(paymentInput);
    if (!paymentInput || isNaN(payment) || payment <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid payment amount.');
      return;
    }
    if (payment > selected.balance) {
      Alert.alert('Amount Too High', `Payment cannot exceed the remaining balance (₱${selected.balance.toFixed(2)}).`);
      return;
    }

  const newAmountPaid = selected.amount_paid + payment;
  const newBalance = Math.max(selected.total - newAmountPaid, 0);
  const newStatus = newBalance <= 0 ? 'paid' : 'partial';

  db.runSync(
    `UPDATE sales SET amount_paid = ?, balance = ?, credit_status = ?, paid_at = ? WHERE id = ?;`,
    [
      newAmountPaid,
      newBalance,
      newStatus,
      newStatus === 'paid' ? new Date().toISOString() : null,   // 👈 idagdag
      selected.id,
    ]

    );

    loadCredits();
    closeDetail();
    Alert.alert(
      newStatus === 'paid' ? 'Fully Paid! ✅' : 'Payment Recorded',
      newStatus === 'paid'
        ? `${selected.customer_name}'s credit is now fully paid.`
        : `Remaining balance: ₱${newBalance.toFixed(2)}`
    );
  };

  const markFullyPaid = () => {
    if (!selected) return;
    Alert.alert(
      'Mark as Paid',
      `Mark ${selected.customer_name}'s ₱${selected.balance.toFixed(2)} balance as fully paid?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
 onPress: () => {
  db.runSync(
    `UPDATE sales SET amount_paid = ?, balance = 0, credit_status = 'paid', paid_at = ? WHERE id = ?;`,
    [selected.total, new Date().toISOString(), selected.id]
  );
  loadCredits();
  closeDetail();
},
        },
      ]
    );
  };

  const deleteCredit = (item) => {
  if (!item) return;
  Alert.alert(
    'Delete Record',
    `Delete ${item.customer_name}'s credit record? This cannot be undone.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          db.runSync(`DELETE FROM sale_items WHERE sale_id = ?;`, [item.id]);
          db.runSync(`DELETE FROM sales WHERE id = ?;`, [item.id]);
          loadCredits();
          if (selected?.id === item.id) closeDetail();
        },
      },
    ]
  );
};
  return (
    <View style={styles.container}>
      <TextInput
        placeholder="Search customer name..."
        placeholderTextColor="#aaa"
        style={styles.search}
        value={search}
        onChangeText={setSearch}
      />

      <View style={styles.filterBarWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterBar}>
          {FILTER_OPTIONS.map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, filter === f && styles.filterChipActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.filterChipText, filter === f && styles.filterChipTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <View style={styles.sortBarWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortBar}>
          {SORT_OPTIONS.map((s) => (
            <TouchableOpacity
              key={s.key}
              style={[styles.sortChip, sortKey === s.key && styles.sortChipActive]}
              onPress={() => setSortKey(s.key)}
            >
              <Text style={[styles.sortChipText, sortKey === s.key && styles.sortChipTextActive]}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={sortedCredits}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={<Text style={styles.emptyText}>No credit records found.</Text>}
        renderItem={({ item }) => {
          const overdue = isOverdue(item);
          return (
            <TouchableOpacity style={styles.creditCard} onPress={() => openDetail(item)}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.customerName}>{item.customer_name}</Text>
                  <Text style={styles.creditMeta}>
                    Total: ₱{item.total.toFixed(2)}  ·  Paid: ₱{item.amount_paid.toFixed(2)}
                  </Text>
                  {item.deadline ? (
                    <Text style={[styles.deadlineText, overdue && styles.overdueText]}>
                      {overdue ? 'Overdue — ' : 'Due '}{item.deadline}
                    </Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.balanceAmount}>₱{item.balance.toFixed(2)}</Text>
                  <View style={[styles.statusBadge, styles[`status_${item.credit_status}`]]}>
                    <Text style={styles.statusBadgeText}>{item.credit_status.toUpperCase()}</Text>
                  </View>
                </View>
                <TouchableOpacity
                style={styles.trashBtn}
                onPress={() => deleteCredit(item)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                <Ionicons name="trash-outline" size={20} color="#e53935" />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <Modal visible={detailVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selected && (
              <>
                <Text style={styles.modalTitle}>{selected.customer_name}</Text>
                <Text style={styles.detailRow}>Total: ₱{selected.total.toFixed(2)}</Text>
                <Text style={styles.detailRow}>Paid so far: ₱{selected.amount_paid.toFixed(2)}</Text>
                <Text style={[styles.detailRow, styles.balanceHighlight]}>
                  Remaining Balance: ₱{selected.balance.toFixed(2)}
                </Text>
                {selected.deadline ? (
                  <Text style={[styles.detailRow, isOverdue(selected) && styles.overdueText]}>
                    Deadline: {selected.deadline}{isOverdue(selected) ? ' (Overdue)' : ''}
                  </Text>
                ) : null}

                {selected.credit_status !== 'paid' && (
                  <>
                    <Text style={styles.inputLabel}>Enter Payment Amount</Text>
                    <TextInput
                      placeholder="e.g. 100"
                      placeholderTextColor="#aaa"
                      style={styles.input}
                      keyboardType="numeric"
                      value={paymentInput}
                      onChangeText={setPaymentInput}
                    />

                    <TouchableOpacity style={styles.saveBtn} onPress={addPayment}>
                      <Text style={styles.saveText}>Add Payment</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.paidBtn} onPress={markFullyPaid}>
                      <Text style={styles.saveText}>Mark as Fully Paid</Text>
                    </TouchableOpacity>
                  </>
                )}

                <TouchableOpacity style={styles.deleteBtn} onPress={() => deleteCredit(selected)}>
                <Text style={styles.deleteText}>Delete Record</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={closeDetail}>
                  <Text style={styles.cancelText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 15 },
  search: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 10, color: '#111' },

  filterBarWrap: { marginBottom: 8 },
  filterBar: { gap: 8 },
  filterChip: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#f0f0f0', marginRight: 8 },
  filterChipActive: { backgroundColor: '#009688' },
  filterChipText: { color: '#555', fontSize: 13, fontWeight: '600' },
  filterChipTextActive: { color: '#fff' },

  sortBarWrap: { marginBottom: 10 },
  sortBar: { gap: 8 },
  sortChip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#009688', marginRight: 8 },
  sortChipActive: { backgroundColor: '#E0F2F1' },
  sortChipText: { color: '#009688', fontSize: 12, fontWeight: '600' },
  sortChipTextActive: { color: '#00695c' },

  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  creditCard: { backgroundColor: '#f9f9f9', padding: 15, borderRadius: 10, marginBottom: 10, borderWidth: 1, borderColor: '#eee' },
  customerName: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  creditMeta: { fontSize: 12, color: '#666', marginTop: 3 },
  deadlineText: { fontSize: 12, color: '#888', marginTop: 3 },
  overdueText: { color: '#e53935', fontWeight: '700' },

  balanceAmount: { fontSize: 16, fontWeight: 'bold', color: '#e53935' },
  statusBadge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  statusBadgeText: { fontSize: 10, fontWeight: '700', color: '#fff' },
  status_unpaid: { backgroundColor: '#e53935' },
  status_partial: { backgroundColor: '#fb8c00' },
  status_paid: { backgroundColor: '#009688' },
  trashBtn: { marginLeft: 10, padding: 4 },
  deleteBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e53935', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  deleteText: { color: '#e53935', fontWeight: 'bold' },

  emptyText: { textAlign: 'center', color: '#999', marginVertical: 20 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 10, width: '85%', maxHeight: '85%' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#009688', marginBottom: 10 },
  detailRow: { fontSize: 14, color: '#333', marginBottom: 6 },
  balanceHighlight: { fontSize: 16, fontWeight: 'bold', color: '#e53935' },

  inputLabel: { fontSize: 13, fontWeight: '700', color: '#444', marginBottom: 6, marginTop: 10 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 10, color: '#111' },

  saveBtn: { backgroundColor: '#009688', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  paidBtn: { backgroundColor: '#00695c', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  saveText: { color: '#fff', fontWeight: 'bold' },
  cancelText: { color: '#009688', marginTop: 12, textAlign: 'center' },
});