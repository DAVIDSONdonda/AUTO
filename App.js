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
  DeviceEventEmitter,
  ScrollView,
  Alert,
  Switch,
} from 'react-native';

const { ButtonDetector } = NativeModules;

export default function App() {
  const [resourceId, setResourceId] = useState('com.zhiliaoapp.musically:id/ejl');
  const [autoClick, setAutoClick] = useState(true);
  const [logs, setLogs] = useState([]);
  const [detecting, setDetecting] = useState(false);

  const pushLog = (msg) => {
    setLogs((prev) =>
      [`${new Date().toLocaleTimeString()}  ${msg}`, ...prev].slice(0, 80)
    );
  };

  useEffect(() => {
    if (!ButtonDetector) {
      pushLog('❌ Module natif ButtonDetector introuvable (null)');
      return;
    }

    const subDetected = DeviceEventEmitter.addListener('ButtonDetected', (e) => {
      pushLog(`🔍 Bouton trouvé : ${e.resourceId} bounds=${JSON.stringify(e.bounds)}`);
    });
    const subClicked = DeviceEventEmitter.addListener('ButtonClicked', (e) => {
      pushLog(`✅ Bouton cliqué : ${e.resourceId}`);
      setDetecting(false);
    });
    const subErr = DeviceEventEmitter.addListener('ButtonDetectError', (e) => {
      pushLog(`❌ Erreur : ${e.message}`);
      setDetecting(false);
    });

    return () => {
      subDetected.remove();
      subClicked.remove();
      subErr.remove();
    };
  }, []);

  const openAccessibilitySettings = async () => {
    if (!ButtonDetector) {
      Alert.alert('Erreur', 'Module natif ButtonDetector introuvable');
      return;
    }
    try {
      await ButtonDetector.openAccessibilitySettings();
    } catch (e) {
      Alert.alert('Erreur', String(e));
    }
  };

  const startDetection = async () => {
    if (!ButtonDetector) {
      Alert.alert('Erreur', 'Module natif ButtonDetector introuvable');
      return;
    }
    if (!resourceId.trim()) {
      Alert.alert('Erreur', 'Écris un resource ID');
      return;
    }
    try {
      setDetecting(true);
      pushLog(`🔍 Démarrage : ${resourceId.trim()} autoClick=${autoClick}`);
      await ButtonDetector.startDetection(resourceId.trim(), autoClick);
    } catch (e) {
      pushLog(`❌ ${e.message || e}`);
      setDetecting(false);
    }
  };

  const stopDetection = async () => {
    if (!ButtonDetector) return;
    try {
      await ButtonDetector.stopDetection();
      pushLog('⏹️ Détection arrêtée');
      setDetecting(false);
    } catch (e) {
      pushLog(`❌ ${e.message || e}`);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content}>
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
              <Text key={i} style={styles.logLine}>
                {l}
              </Text>
            ))
          )}
        </View>
      </ScrollView>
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
  btnText: { color: '#fff', textAlign: 'center', fontWeight: '600' },
  logs: { backgroundColor: '#0f172a', borderRadius: 8, padding: 10, minHeight: 180 },
  logLine: { color: '#22d3ee', fontSize: 11, fontFamily: 'monospace', marginBottom: 2 },
  logEmpty: { color: '#64748b', fontStyle: 'italic' },
});
