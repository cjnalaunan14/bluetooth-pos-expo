import { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Modal,
    StyleSheet,
    Text, TouchableOpacity,
    View
} from 'react-native';
import { connectUSBPrinter, getUSBDevices } from '../utils/usbPrinter';

export default function USBPrinterPickerModal({ visible, onClose, onConnected }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(null); // device currently connecting

  const scanDevices = async () => {
    setLoading(true);
    try {
      const list = await getUSBDevices();
      setDevices(list);
      if (list.length === 0) {
        Alert.alert('Wala pang nakitang printer', 'Siguraduhing naka-plug ang USB printer at may OTG adapter kung tablet/phone.');
      }
    } catch (e) {
      Alert.alert('Error', e.message || 'Hindi ma-scan ang USB devices.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = async (device) => {
    setConnecting(device.device_name);
    try {
      await connectUSBPrinter(device);
      onConnected && onConnected();
      onClose();
    } catch (e) {
      Alert.alert('Connection Failed', 'Hindi ma-connect ang printer. Subukan ulit.');
    } finally {
      setConnecting(null);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onShow={scanDevices}>
      <View style={styles.overlay}>
        <View style={styles.content}>
          <Text style={styles.title}>Select USB Printer</Text>

          {loading ? (
            <ActivityIndicator style={{ marginVertical: 20 }} color="#009688" />
          ) : (
            <FlatList
              data={devices}
              keyExtractor={(item) => `${item.vendor_id}-${item.product_id}`}
              ListEmptyComponent={
                <Text style={styles.emptyText}>Walang nakitang USB printer.</Text>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.deviceRow}
                  onPress={() => handleSelect(item)}
                  disabled={!!connecting}
                >
                  <Text style={styles.deviceName}>🖨️ {item.device_name}</Text>
                  {connecting === item.device_name && <ActivityIndicator size="small" color="#009688" />}
                </TouchableOpacity>
              )}
            />
          )}

          <TouchableOpacity style={styles.rescanBtn} onPress={scanDevices}>
            <Text style={styles.rescanText}>🔄 Rescan</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  content: { backgroundColor: '#fff', borderRadius: 14, padding: 20, width: '85%', maxHeight: '70%' },
  title: { fontSize: 18, fontWeight: 'bold', color: '#009688', marginBottom: 10, textAlign: 'center' },
  emptyText: { textAlign: 'center', color: '#aaa', marginVertical: 20 },
  deviceRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 12, borderBottomWidth: 1, borderBottomColor: '#eee'
  },
  deviceName: { fontSize: 14, color: '#333' },
  rescanBtn: { marginTop: 10, padding: 10, alignItems: 'center' },
  rescanText: { color: '#009688', fontWeight: '600' },
  closeBtn: { backgroundColor: '#009688', borderRadius: 8, padding: 12, alignItems: 'center', marginTop: 8 },
  closeText: { color: '#fff', fontWeight: 'bold' },
});