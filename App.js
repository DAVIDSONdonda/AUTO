import { useState, useEffect } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  NativeModules,
  Alert,
  Switch,
} from 'react-native';

// Module généré et enregistré par app.config.js.
const { ResourceIdBridge } = NativeModules;

export default function App() {
  const [resourceId, setResourceId] = useState('com.zhiliaoapp.musically:id/ejl');
  const [autoClick, setAutoClick] = useState(true);
  const [logs, setLogs] = useState([]);
  const [detecting, setDetecting] = useState(false);
  const [capturedTemplate, setCapturedTemplate] = useState(null);
  const [detectionRegion, setDetectionRegion] = useState(null);

  const pushLog = (msg) => {
    setLogs((prev) =>
      [`${new Date().toLocaleTimeString()}  ${msg}`, ...prev].slice(0, 80)
    );
  };

  useEffect(() => {
    if (!ResourceIdBridge) {
      pushLog('❌ Module natif ResourceIdBridge introuvable');
    }
  }, []);

  const checkModule = () => {
    if (!ResourceIdBridge) {
      Alert.alert(
        'Erreur',
        'Module natif introuvable. Installe une build Android native, pas Expo Go.'
      );
      return false;
    }
    return true;
  };

  const captureScreenRegion = async () => {
    if (!checkModule()) return;
    try {
      pushLog('📸 Autorisation de capture d’écran demandée');
      const result = await ResourceIdBridge.captureScreenRegion();
      setCapturedTemplate(result);
      pushLog(`✅ Zone enregistrée : ${result.width}x${result.height}`);
    } catch (e) {
      if (!String(e?.message || e).toLowerCase().includes('annul')) {
        pushLog(`❌ Capture : ${e?.message || e}`);
      }
    }
  };

  const captureDetectionRegion = async () => {
    if (!checkModule()) return;
    try {
      pushLog('📐 Sélection de la région de recherche');
      const result = await ResourceIdBridge.captureScreenRegion();
      setDetectionRegion(result);
      pushLog(`✅ Région de recherche : ${result.width}x${result.height}`);
    } catch (e) {
      if (!String(e?.message || e).toLowerCase().includes('annul')) {
        pushLog(`❌ Région : ${e?.message || e}`);
      }
    }
  };

  const openAccessibilitySettings = async () => {
    if (!checkModule()) return;
    try {
      await ResourceIdBridge.openAccessibilitySettings();
    } catch (e) {
      Alert.alert('Erreur', String(e?.message || e));
    }
  };

  const startDetection = async () => {
    if (!checkModule()) return;

    const id = resourceId.trim();
    if (!id) {
      Alert.alert('Erreur', 'Écris un resource ID');
      return;
    }

    try {
      setDetecting(true);
      pushLog(`🔍 Démarrage : ${id} autoClick=${autoClick}`);
      await ResourceIdBridge.setResourceId(id);

      if (autoClick) {
        await ResourceIdBridge.startAuto();
        pushLog('✅ Détection automatique activée');
      } else {
        const clicked = await ResourceIdBridge.detectAndClick();
        pushLog(clicked ? '✅ Bouton trouvé et cliqué' : 'ℹ️ Bouton introuvable');
        setDetecting(false);
      }
    } catch (e) {
      pushLog(`❌ ${e?.message || e}`);
      setDetecting(false);
    }
  };

  const stopDetection = async () => {
    if (!checkModule()) return;
    try {
      await ResourceIdBridge.stopAuto();
      pushLog('⏹️ Détection arrêtée');
      setDetecting(false);
    } catch (e) {
      pushLog(`❌ ${e?.message || e}`);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.content}>
        <Text style={styles.title}>Détecteur + clic auto</Text>

        <Text style={styles.label}>Resource ID</Text>
        <TextInput
          style={styles.input}
          value={resourceId}
          onChangeText={setResourceId}
          placeholder="ex: com.app:id/button"
          autoCapitalize="none"
          autoCorrect={false}
        />

        <View style={styles.switchRow}>
          <Text style={styles.label}>Cliquer automatiquement</Text>
          <Switch value={autoClick} onValueChange={setAutoClick} />
        </View>

        <TouchableOpacity style={styles.btnSecondary} onPress={openAccessibilitySettings}>
          <Text style={styles.btnText}>1. Activer le service d'accessibilité</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.btnCapture} onPress={captureScreenRegion}>
          <Text style={styles.btnText}>📸 1. Capturer l'image modèle</Text>
        </TouchableOpacity>
        {capturedTemplate && (
          <Text style={styles.templateInfo}>
            Modèle enregistré : {capturedTemplate.width} × {capturedTemplate.height}px
          </Text>
        )}

        <TouchableOpacity style={styles.btnRegion} onPress={captureDetectionRegion}>
          <Text style={styles.btnText}>📐 2. Définir la région de recherche</Text>
        </TouchableOpacity>
        {detectionRegion && (
          <Text style={styles.regionInfo}>
            Région enregistrée : x={detectionRegion.x}, y={detectionRegion.y},{'
'}
            {detectionRegion.width} × {detectionRegion.height}px
          </Text>
        )}

        {!detecting ? (
          <TouchableOpacity style={styles.btnPrimary} onPress={startDetection}>
            <Text style={styles.btnText}>2. Démarrer la détection</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.btnDanger} onPress={stopDetection}>
            <Text style={styles.btnText}>⏹️ Arrêter</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.label}>Journal</Text>
        <View style={styles.logs}>
          {logs.length === 0 ? (
            <Text style={styles.logEmpty}>Aucun événement</Text>
          ) : (
            logs.map((l, i) => (
              <Text key={i} style={styles.logLine}>{l}</Text>
            ))
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16 },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 12, marginBottom: 6 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    backgroundColor: '#fafafa',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  btnPrimary: { backgroundColor: '#2563eb', padding: 14, borderRadius: 8, marginTop: 16 },
  btnSecondary: { backgroundColor: '#6b7280', padding: 14, borderRadius: 8, marginTop: 16 },
  btnDanger: { backgroundColor: '#dc2626', padding: 14, borderRadius: 8, marginTop: 16 },
  btnCapture: { backgroundColor: '#059669', padding: 14, borderRadius: 8, marginTop: 12 },
  templateInfo: { color: '#047857', fontSize: 12, marginTop: 8 },
  btnRegion: { backgroundColor: '#7c3aed', padding: 14, borderRadius: 8, marginTop: 12 },
  regionInfo: { color: '#6d28d9', fontSize: 12, marginTop: 8 },
  btnText: { color: '#fff', textAlign: 'center', fontWeight: '600' },
  logs: { backgroundColor: '#0f172a', borderRadius: 8, padding: 10, minHeight: 180 },
  logLine: { color: '#22d3ee', fontSize: 11, fontFamily: 'monospace', marginBottom: 2 },
  logEmpty: { color: '#64748b', fontStyle: 'italic' },
});
