import { useState } from 'react';
import {
    ActivityIndicator, Alert, FlatList, Modal,
    StyleSheet, Text, TouchableOpacity, View
} from 'react-native';
import { connectBluetoothPrinter, scanBluetoothPrinters } from '../utils/bluetoothPrinter';

export default function BluetoothPrinterPickerModal({ visible, onClose, onConnected }) {
  const [devices, setDevices] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(null);

  const scan = async () => {
    setScanning(true);
    try {
      const list = await scanBluetoothPrinters();
      setDevices(list);
    } catch (e) {
      Alert.alert(
        'Scan Error',
        'Hindi makapag-scan ng Bluetooth devices. Siguraduhing naka-ON ang Bluetooth, naka-pair na ang printer sa phone settings, at pinayagan ang Bluetooth permission.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleSelect = async (device) => {
    setConnecting(device.inner_mac_address);
    try {
      await connectBluetoothPrinter(device);
      onConnected && (await onConnected());
      onClose();
    } catch (e) {
      Alert.alert('Connection Error', 'Hindi makonekta sa printer. Subukan ulit.');
    } finally {
      setConnecting(null);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onShow={scan}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Piliin ang Bluetooth Printer</Text>

          {scanning ? (
            <ActivityIndicator color="#009688" style={{ marginVertical: 20 }} />
          ) : (
            <FlatList
              data={devices}
              keyExtractor={(item) => item.inner_mac_address}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  Walang nakitang paired device. I-pair muna ang printer sa Bluetooth settings ng phone.
                </Text>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.deviceRow}
                  onPress={() => handleSelect(item)}
                  disabled={!!connecting}
                >
                  <Text style={styles.deviceName}>{item.device_name || 'Unknown Device'}</Text>
                  {connecting === item.inner_mac_address ? (
                    <ActivityIndicator color="#009688" />
                  ) : (
                    <Text style={styles.deviceMac}>{item.inner_mac_address}</Text>
                  )}
                </TouchableOpacity>
              )}
            />
          )}

          <TouchableOpacity style={styles.rescanBtn} onPress={scan} disabled={scanning}>
            <Text style={styles.rescanText}>🔄 I-scan Ulit</Text>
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
  sheet: { backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '88%', maxHeight: '70%' },
  title: { fontSize: 17, fontWeight: 'bold', color: '#009688', marginBottom: 14, textAlign: 'center' },
  emptyText: { textAlign: 'center', color: '#888', marginVertical: 20, fontSize: 13 },
  deviceRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#f7f7f7', borderRadius: 10, padding: 14, marginBottom: 8,
  },
  deviceName: { fontSize: 14, fontWeight: '600', color: '#333' },
  deviceMac: { fontSize: 12, color: '#aaa' },
  rescanBtn: { alignItems: 'center', paddingVertical: 10, marginTop: 4 },
  rescanText: { color: '#009688', fontWeight: '600' },
  closeBtn: { alignItems: 'center', paddingVertical: 10, marginTop: 4 },
  closeText: { color: '#e53935', fontWeight: '600' },
});