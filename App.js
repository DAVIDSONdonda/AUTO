import { useEffect, useState } from 'react';
import {
  Alert,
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
const STORAGE_KEY = '@auto/captured-images-v1';

export default function App() {
  const [resourceId, setResourceId] = useState('com.zhiliaoapp.musically:id/ejl');
  const [autoClick, setAutoClick] = useState(true);
  const [logs, setLogs] = useState([]);
  const [detecting, setDetecting] = useState(false);
  const [detectionRegion, setDetectionRegion] = useState(null);
  const [images, setImages] = useState([]);
  const [nameModal, setNameModal] = useState(false);
  const [imageName, setImageName] = useState('');
  const [pendingCapture, setPendingCapture] = useState(null);

  const pushLog = (message) => {
    setLogs((previous) =>
      [`${new Date().toLocaleTimeString()}  ${message}`, ...previous].slice(0, 80)
    );
  };

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((value) => {
      if (!value) return;
      try {
        setImages(JSON.parse(value));
      } catch {
        pushLog('❌ Impossible de lire la liste des images');
      }
    });
    if (!ResourceIdBridge) pushLog('❌ Module natif introuvable');
  }, []);

  const persistImages = async (nextImages) => {
    setImages(nextImages);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextImages));
  };

  const checkModule = () => {
    if (ResourceIdBridge) return true;
    Alert.alert('Erreur', 'Installe une nouvelle APK native. Expo Go ne contient pas le module Android.');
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
      pushLog('📸 Sélection de l’image modèle');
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
      pushLog('📐 Sélection de la région de recherche');
      const capture = await ResourceIdBridge.captureScreenRegion();
      setDetectionRegion(capture);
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
    await persistImages([item, ...images]);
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
        onPress: () => persistImages(images.filter((image) => image.id !== item.id)),
      },
    ]);
  };

  const detectImage = async (item) => {
    if (!checkModule()) return;
    if (item.kind !== 'template') {
      Alert.alert('Image modèle nécessaire', 'Sélectionne une image modèle, pas une région.');
      return;
    }
    if (!detectionRegion) {
      Alert.alert('Région manquante', 'Définis d’abord la région de recherche.');
      return;
    }
    if (typeof ResourceIdBridge.detectTemplate !== 'function') {
      Alert.alert('Reconnaissance en préparation', 'Le bouton est prêt ; la comparaison native sera activée dans la prochaine build.');
      return;
    }
    try {
      setDetecting(true);
      const result = await ResourceIdBridge.detectTemplate(
        item.path,
        detectionRegion.x,
        detectionRegion.y,
        detectionRegion.width,
        detectionRegion.height,
        autoClick
      );
      pushLog(result.found ? `✅ « ${item.name} » trouvée` : `ℹ️ « ${item.name} » non trouvée`);
    } catch (error) {
      pushLog(`❌ Détection : ${error?.message || error}`);
    } finally {
      setDetecting(false);
    }
  };

  const openAccessibilitySettings = async () => {
    if (!checkModule()) return;
    try {
      await ResourceIdBridge.openAccessibilitySettings();
    } catch (error) {
      Alert.alert('Erreur', String(error?.message || error));
    }
  };

  const startDetection = async () => {
    if (!checkModule()) return;
    const id = resourceId.trim();
    if (!id) return Alert.alert('Erreur', 'Écris un resource ID');
    try {
      setDetecting(true);
      await ResourceIdBridge.setResourceId(id);
      if (autoClick) {
        await ResourceIdBridge.startAuto();
        pushLog('✅ Détection par resource ID activée');
      } else {
        const clicked = await ResourceIdBridge.detectAndClick();
        pushLog(clicked ? '✅ Bouton trouvé et cliqué' : 'ℹ️ Bouton introuvable');
        setDetecting(false);
      }
    } catch (error) {
      pushLog(`❌ ${error?.message || error}`);
      setDetecting(false);
    }
  };

  const stopDetection = async () => {
    if (!checkModule()) return;
    await ResourceIdBridge.stopAuto();
    setDetecting(false);
    pushLog('⏹️ Détection arrêtée');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Détecteur + clic auto</Text>
        <Text style={styles.label}>Resource ID</Text>
        <TextInput style={styles.input} value={resourceId} onChangeText={setResourceId} autoCapitalize="none" autoCorrect={false} />
        <View style={styles.switchRow}>
          <Text style={styles.label}>Cliquer automatiquement</Text>
          <Switch value={autoClick} onValueChange={setAutoClick} />
        </View>

        <TouchableOpacity style={styles.btnSecondary} onPress={openAccessibilitySettings}>
          <Text style={styles.btnText}>Activer le service d'accessibilité</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnCapture} onPress={captureTemplate}>
          <Text style={styles.btnText}>📸 Capturer une image modèle</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnRegion} onPress={captureDetectionRegion}>
          <Text style={styles.btnText}>📐 Capturer la région de recherche</Text>
        </TouchableOpacity>
        {detectionRegion && <Text style={styles.regionInfo}>Région : x={detectionRegion.x}, y={detectionRegion.y} — {detectionRegion.width} × {detectionRegion.height}px</Text>}

        {!detecting ? (
          <TouchableOpacity style={styles.btnPrimary} onPress={startDetection}>
            <Text style={styles.btnText}>Démarrer la détection par ID</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.btnDanger} onPress={stopDetection}>
            <Text style={styles.btnText}>⏹️ Arrêter</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.sectionTitle}>Images capturées ({images.length})</Text>
        {images.length === 0 ? (
          <Text style={styles.empty}>Aucune image enregistrée.</Text>
        ) : images.map((item) => (
          <View key={item.id} style={styles.card}>
            <Image source={{ uri: `file://${item.path}` }} style={styles.preview} resizeMode="contain" />
            <View style={styles.cardBody}>
              <Text style={styles.imageName}>{item.name}</Text>
              <Text style={styles.imageMeta}>{item.kind === 'template' ? 'Image modèle' : 'Région'} · {item.width} × {item.height}px</Text>
              {item.kind === 'template' && <TouchableOpacity style={styles.detectButton} onPress={() => detectImage(item)}><Text style={styles.btnText}>🔎 Détecter</Text></TouchableOpacity>}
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
              <TouchableOpacity style={styles.btnPrimary} onPress={saveNamedCapture}><Text style={styles.btnText}>Enregistrer</Text></TouchableOpacity>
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
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: 22, marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 12, marginBottom: 6 },
  input: { height: 48, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, fontSize: 14, backgroundColor: '#fafafa' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  btnPrimary: { backgroundColor: '#2563eb', padding: 14, borderRadius: 8, marginTop: 16 },
  btnSecondary: { backgroundColor: '#6b7280', padding: 14, borderRadius: 8, marginTop: 16 },
  btnDanger: { backgroundColor: '#dc2626', padding: 14, borderRadius: 8, marginTop: 16 },
  btnCapture: { backgroundColor: '#059669', padding: 14, borderRadius: 8, marginTop: 12 },
  btnRegion: { backgroundColor: '#7c3aed', padding: 14, borderRadius: 8, marginTop: 12 },
  detectButton: { backgroundColor: '#0f766e', padding: 9, borderRadius: 6, marginTop: 10 },
  deleteButton: { padding: 8, marginTop: 4 },
  btnText: { color: '#fff', textAlign: 'center', fontWeight: '600' },
  deleteText: { color: '#dc2626', textAlign: 'center' },
  regionInfo: { color: '#6d28d9', fontSize: 12, marginTop: 8 },
  card: { flexDirection: 'row', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 10, marginTop: 10, backgroundColor: '#f9fafb' },
  preview: { width: 100, height: 100, backgroundColor: '#e5e7eb', borderRadius: 6 },
  cardBody: { flex: 1, paddingLeft: 12 },
  imageName: { fontWeight: '700', fontSize: 16 },
  imageMeta: { color: '#6b7280', fontSize: 12, marginTop: 4 },
  empty: { color: '#64748b', fontStyle: 'italic' },
  logs: { backgroundColor: '#0f172a', borderRadius: 8, padding: 10, minHeight: 120 },
  logLine: { color: '#22d3ee', fontSize: 11, fontFamily: 'monospace', marginBottom: 2 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 12, padding: 18 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 10 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10 },
  cancelButton: { padding: 14, marginTop: 16 },
});
