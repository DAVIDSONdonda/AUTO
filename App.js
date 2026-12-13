import { useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  DeviceEventEmitter,
  Image,
  Modal,
  NativeModules,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { ResourceIdBridge } = NativeModules;
const STORAGE_KEY = '@auto/captured-images-v2';

export default function App() {
  const [autoClick, setAutoClick] = useState(true);
  const [logs, setLogs] = useState([]);
  const [detecting, setDetecting] = useState(false);
  const [images, setImages] = useState([]);
  const [detectionRegion, setDetectionRegion] = useState(null);
  const [nameModal, setNameModal] = useState(false);
  const [imageName, setImageName] = useState('');
  const [pendingCapture, setPendingCapture] = useState(null);

  const pushLog = (message) => {
    setLogs((previous) =>
      [`${new Date().toLocaleTimeString()}  ${message}`, ...previous].slice(0, 100)
    );
  };

  const loadVisualLogs = async () => {
    if (!ResourceIdBridge?.getVisualLogs) return;
    try {
      const nativeLogs = await ResourceIdBridge.getVisualLogs();
      if (Array.isArray(nativeLogs)) setLogs(nativeLogs.slice(0, 100));
    } catch (_) {}
  };

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((value) => {
      if (!value) return;
      try {
        const saved = JSON.parse(value);
        setImages(saved);
        const region = saved.find((item) => item.kind === 'region');
        if (region) setDetectionRegion(region);
      } catch {
        pushLog('❌ Impossible de lire la liste des images');
      }
    });
    loadVisualLogs();

    const visualSubscription = DeviceEventEmitter.addListener('VisualDetected', (event) => {
      const score = event?.score == null ? '' : ` score=${Number(event.score).toFixed(3)}`;
      pushLog(`✅ Image détectée${score} à x=${event?.x ?? 0}, y=${event?.y ?? 0}`);
    });
    const visualErrorSubscription = DeviceEventEmitter.addListener('VisualDetectionError', (event) => {
      pushLog(`❌ Détection visuelle : ${event?.message || 'erreur'}`);
      setDetecting(false);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadVisualLogs();
    });
    return () => {
      visualSubscription.remove();
      visualErrorSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  const persistImages = async (nextImages) => {
    setImages(nextImages);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextImages));
  };

  const checkModule = () => {
    if (ResourceIdBridge) return true;
    Alert.alert('Erreur', 'Installe une APK native récente. Expo Go ne contient pas le module Android.');
    return false;
  };

  const askImageName = (capture, kind) => {
    setPendingCapture({ ...capture, kind });
    setImageName(kind === 'template' ? `image-${images.length + 1}` : `region-${images.length + 1}`);
    setNameModal(true);
  };

  const captureTemplate = async () => {
    if (!checkModule()) return;
    try {
      pushLog('📸 Sélection de l’image modèle dans l’application cible');
      const capture = await ResourceIdBridge.captureScreenRegion();
      askImageName(capture, 'template');
    } catch (error) {
      if (!String(error?.message || error).toLowerCase().includes('annul')) {
        pushLog(`❌ Capture : ${error?.message || error}`);
      }
    }
  };

  const captureDetectionRegion = async () => {
    if (!checkModule()) return;
    try {
      pushLog('📐 Sélection de la région de recherche dans l’application cible');
      const capture = await ResourceIdBridge.captureScreenRegion();
      askImageName(capture, 'region');
    } catch (error) {
      if (!String(error?.message || error).toLowerCase().includes('annul')) {
        pushLog(`❌ Région : ${error?.message || error}`);
      }
    }
  };

  const saveNamedCapture = async () => {
    const name = imageName.trim();
    if (!name || !pendingCapture) {
      Alert.alert('Nom obligatoire', 'Saisis un nom pour cette capture.');
      return;
    }
    const item = {
      id: `${Date.now()}`,
      name,
      kind: pendingCapture.kind,
      path: pendingCapture.path,
      x: pendingCapture.x,
      y: pendingCapture.y,
      width: pendingCapture.width,
      height: pendingCapture.height,
      createdAt: new Date().toISOString(),
    };
    const nextImages = [item, ...images];
    await persistImages(nextImages);
    if (item.kind === 'region') setDetectionRegion(item);
    setNameModal(false);
    setPendingCapture(null);
    setImageName('');
    pushLog(`✅ « ${name} » sauvegardée`);
  };

  const removeImage = (item) => {
    Alert.alert('Supprimer', `Supprimer « ${item.name} » ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          const next = images.filter((image) => image.id !== item.id);
          await persistImages(next);
          if (detectionRegion?.id === item.id) setDetectionRegion(next.find((x) => x.kind === 'region') || null);
        },
      },
    ]);
  };

  const startVisualDetection = async (item) => {
    if (!checkModule()) return;
    if (!detectionRegion) {
      Alert.alert('Région manquante', 'Capture d’abord la région dans laquelle chercher l’image.');
      return;
    }
    if (typeof ResourceIdBridge.startVisualDetection !== 'function') {
      Alert.alert('APK ancienne', 'Reconstruis l’APK avec la dernière version du dépôt.');
      return;
    }
    try {
      setDetecting(true);
      pushLog(`🔎 Recherche continue de « ${item.name} »`);
      await ResourceIdBridge.startVisualDetection(
        item.path,
        detectionRegion.x,
        detectionRegion.y,
        detectionRegion.width,
        detectionRegion.height,
        autoClick
      );
      pushLog('▶️ Détection active en arrière-plan');
    } catch (error) {
      setDetecting(false);
      pushLog(`❌ Démarrage : ${error?.message || error}`);
    }
  };

  const stopVisualDetection = async () => {
    if (!checkModule()) return;
    try {
      await ResourceIdBridge.stopVisualDetection();
      setDetecting(false);
      pushLog('⏹️ Détection visuelle arrêtée');
    } catch (error) {
      pushLog(`❌ Arrêt : ${error?.message || error}`);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Détection visuelle</Text>
        <Text style={styles.subtitle}>Capture une image, définis une région, puis recherche l’image même quand cette application est en arrière-plan.</Text>
        <View style={styles.switchRow}>
          <Text style={styles.label}>Cliquer automatiquement si trouvé</Text>
          <Switch value={autoClick} onValueChange={setAutoClick} />
        </View>

        <TouchableOpacity style={styles.btnSecondary} onPress={captureTemplate}>
          <Text style={styles.btnText}>📸 Capturer l’image modèle</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnRegion} onPress={captureDetectionRegion}>
          <Text style={styles.btnText}>📐 Capturer la région de recherche</Text>
        </TouchableOpacity>
        {detectionRegion && <Text style={styles.regionInfo}>Région active : x={detectionRegion.x}, y={detectionRegion.y} — {detectionRegion.width} × {detectionRegion.height}px</Text>}

        {detecting && (
          <TouchableOpacity style={styles.btnDanger} onPress={stopVisualDetection}>
            <Text style={styles.btnText}>⏹️ Arrêter la détection continue</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.sectionTitle}>Images enregistrées ({images.filter((item) => item.kind === 'template').length})</Text>
        {images.length === 0 ? <Text style={styles.empty}>Aucune image enregistrée.</Text> : images.map((item) => (
          <View key={item.id} style={styles.card}>
            <Image source={{ uri: `file://${item.path}` }} style={styles.preview} resizeMode="contain" />
            <View style={styles.cardBody}>
              <Text style={styles.imageName}>{item.name}</Text>
              <Text style={styles.imageMeta}>{item.kind === 'template' ? 'Image modèle' : 'Région de recherche'} · {item.width} × {item.height}px</Text>
              {item.kind === 'template' && <TouchableOpacity style={styles.detectButton} onPress={() => startVisualDetection(item)}><Text style={styles.btnText}>🔎 Détecter en continu</Text></TouchableOpacity>}
              <TouchableOpacity style={styles.deleteButton} onPress={() => removeImage(item)}><Text style={styles.deleteText}>Supprimer</Text></TouchableOpacity>
            </View>
          </View>
        ))}

        <Text style={styles.sectionTitle}>Journal</Text>
        <View style={styles.logs}>{logs.length === 0 ? <Text style={styles.empty}>Aucun événement</Text> : logs.map((line, index) => <Text key={index} style={styles.logLine}>{line}</Text>)}</View>
      </ScrollView>

      <Modal visible={nameModal} transparent animationType="fade" onRequestClose={() => setNameModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Nommer la capture</Text>
            <TextInput autoFocus style={styles.input} value={imageName} onChangeText={setImageName} placeholder="Ex : bouton démarrer" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={() => setNameModal(false)}><Text>Annuler</Text></TouchableOpacity>
              <TouchableOpacity style={styles.saveButton} onPress={saveNamedCapture}><Text style={styles.btnText}>Enregistrer</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 8 },
  subtitle: { color: '#475569', lineHeight: 20, marginBottom: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: 22, marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 12, marginBottom: 6 },
  input: { height: 48, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, fontSize: 14, backgroundColor: '#fafafa' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  btnSecondary: { backgroundColor: '#059669', padding: 14, borderRadius: 8, marginTop: 16 },
  btnRegion: { backgroundColor: '#7c3aed', padding: 14, borderRadius: 8, marginTop: 12 },
  btnDanger: { backgroundColor: '#dc2626', padding: 14, borderRadius: 8, marginTop: 12 },
  saveButton: { backgroundColor: '#2563eb', padding: 14, borderRadius: 8, marginTop: 16 },
  detectButton: { backgroundColor: '#0f766e', padding: 9, borderRadius: 6, marginTop: 10 },
  btnText: { color: '#fff', textAlign: 'center', fontWeight: '600' },
  regionInfo: { color: '#6d28d9', fontSize: 12, marginTop: 8 },
  card: { flexDirection: 'row', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 10, marginTop: 10, backgroundColor: '#f9fafb' },
  preview: { width: 100, height: 100, backgroundColor: '#e5e7eb', borderRadius: 6 },
  cardBody: { flex: 1, paddingLeft: 12 },
  imageName: { fontWeight: '700', fontSize: 16 },
  imageMeta: { color: '#6b7280', fontSize: 12, marginTop: 4 },
  deleteButton: { padding: 8, marginTop: 4 },
  deleteText: { color: '#dc2626', textAlign: 'center' },
  empty: { color: '#64748b', fontStyle: 'italic' },
  logs: { backgroundColor: '#0f172a', borderRadius: 8, padding: 10, minHeight: 120 },
  logLine: { color: '#22d3ee', fontSize: 11, fontFamily: 'monospace', marginBottom: 2 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 12, padding: 18 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 10 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  cancelButton: { padding: 14, marginTop: 16 },
});
