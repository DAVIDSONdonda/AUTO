import React, { useEffect, useState } from "react";
import {
  NativeModules,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";

const ResourceIdBridge = NativeModules?.ResourceIdBridge ?? null;

export default function App() {
  const [resourceId, setResourceId] = useState("");
  const [serviceEnabled, setServiceEnabled] = useState(false);
  const [autoMode, setAutoMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState(["[INIT] Application prête."]);

  const log = (message) => setLogs((items) => [`[${new Date().toLocaleTimeString("fr-FR")}] ${message}`, ...items].slice(0, 8));

  const refreshStatus = async () => {
    if (!ResourceIdBridge?.isAccessibilityServiceEnabled) return;
    try { setServiceEnabled(Boolean(await ResourceIdBridge.isAccessibilityServiceEnabled())); }
    catch (error) { log(`Erreur service : ${error?.message || error}`); }
  };

  useEffect(() => {
    refreshStatus();
    const timer = setInterval(refreshStatus, 2000);
    return () => clearInterval(timer);
  }, []);

  const openSettings = async () => {
    if (!ResourceIdBridge?.openAccessibilitySettings) return log("Module Android non chargé.");
    await ResourceIdBridge.openAccessibilitySettings();
    log("Réglages Accessibilité ouverts.");
  };

  const detectAndClick = async () => {
    const id = resourceId.trim();
    if (!id) return log("Saisissez un Resource ID.");
    if (!ResourceIdBridge) return log("Cette fonction nécessite l’APK Android.");
    if (!serviceEnabled) return log("Activez d’abord le service d’accessibilité.");
    setBusy(true);
    try {
      await ResourceIdBridge.setResourceId(id);
      const clicked = await ResourceIdBridge.detectAndClick();
      log(clicked ? `Élément cliqué : ${id}` : `Élément introuvable : ${id}`);
    } catch (error) { log(`Erreur : ${error?.message || error}`); }
    finally { setBusy(false); }
  };

  const toggleAuto = async () => {
    const id = resourceId.trim();
    if (!id || !ResourceIdBridge || !serviceEnabled) return log("Saisissez un ID et activez le service.");
    try {
      await ResourceIdBridge.setResourceId(id);
      if (autoMode) { await ResourceIdBridge.stopAuto(); setAutoMode(false); log("Mode automatique arrêté."); }
      else { await ResourceIdBridge.startAuto(); setAutoMode(true); log(`Mode automatique actif pour ${id}.`); }
    } catch (error) { log(`Erreur automatique : ${error?.message || error}`); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.kicker}>ANDROID DIAGNOSTICS</Text>
        <Text style={styles.title}>Resource ID Clicker</Text>
        <Text style={styles.subtitle}>Détecter et cliquer un élément visible dans l’application active.</Text>

        <View style={styles.statusCard}>
          <View style={[styles.dot, serviceEnabled && styles.dotOn]} />
          <View style={styles.statusText}>
            <Text style={styles.label}>SERVICE ACCESSIBILITÉ</Text>
            <Text style={styles.status}>{serviceEnabled ? "ACTIF" : "INACTIF"}</Text>
          </View>
          <TouchableOpacity style={styles.smallButton} onPress={openSettings}>
            <Text style={styles.buttonText}>{serviceEnabled ? "Réglages" : "Activer"}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>RESOURCE ID CIBLE</Text>
        <TextInput
          value={resourceId}
          onChangeText={setResourceId}
          placeholder="com.example.app:id/button"
          placeholderTextColor="#718096"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <View style={styles.actions}>
          <TouchableOpacity style={[styles.button, styles.primary]} onPress={detectAndClick} disabled={busy}>
            <Text style={styles.buttonText}>{busy ? "Analyse…" : "Détecter et cliquer"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.button, autoMode ? styles.stop : styles.secondary]} onPress={toggleAuto}>
            <Text style={styles.buttonText}>{autoMode ? "Arrêter" : "Auto"}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.logCard}>
          <Text style={styles.label}>JOURNAL</Text>
          {logs.map((line, index) => <Text key={`${line}-${index}`} style={styles.log}>{line}</Text>)}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0f172a" },
  container: { padding: 20, gap: 14 },
  kicker: { color: "#2dd4bf", fontSize: 12, fontWeight: "700", letterSpacing: 2 },
  title: { color: "#f8fafc", fontSize: 30, fontWeight: "800" },
  subtitle: { color: "#94a3b8", fontSize: 15, lineHeight: 22, marginBottom: 8 },
  statusCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#1e293b", borderRadius: 14, padding: 16 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: "#f59e0b", marginRight: 12 },
  dotOn: { backgroundColor: "#34d399" },
  statusText: { flex: 1 },
  label: { color: "#94a3b8", fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  status: { color: "#f8fafc", fontSize: 18, fontWeight: "700", marginTop: 3 },
  input: { backgroundColor: "#1e293b", color: "#f8fafc", borderColor: "#334155", borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 15 },
  actions: { flexDirection: "row", gap: 10 },
  button: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, borderRadius: 10, paddingHorizontal: 12 },
  smallButton: { backgroundColor: "#2563eb", borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12 },
  primary: { backgroundColor: "#14b8a6" },
  secondary: { backgroundColor: "#2563eb" },
  stop: { backgroundColor: "#dc2626" },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  logCard: { backgroundColor: "#1e293b", borderRadius: 14, padding: 16, gap: 8 },
  log: { color: "#cbd5e1", fontSize: 12, fontFamily: "monospace" },
});
