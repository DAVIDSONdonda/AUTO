import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ScreenContainer } from "@/components/screen-container";

const COLORS = {
  background: "#101827",
  panel: "#172235",
  panelRaised: "#1D2B42",
  border: "#2D405D",
  text: "#F4F7FB",
  muted: "#91A4BF",
  teal: "#2DD4BF",
  tealDark: "#0F766E",
  amber: "#F59E0B",
  red: "#FB7185",
  green: "#34D399",
};

type ResourceIdBridge = {
  setResourceId: (resourceId: string) => Promise<void>;
  isAccessibilityServiceEnabled: () => Promise<boolean>;
  openAccessibilitySettings: () => Promise<void>;
  detectAndClick: () => Promise<boolean>;
  startAuto: () => Promise<void>;
  stopAuto: () => Promise<void>;
};

const nativeBridge = (globalThis as typeof globalThis & {
  __nativeResourceIdBridge?: ResourceIdBridge;
}).__nativeResourceIdBridge;

// NativeModules est lu dynamiquement pour que l'aperçu web reste utilisable.
function getBridge(): ResourceIdBridge | null {
  if (Platform.OS === "web") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { NativeModules } = require("react-native") as {
      NativeModules: { ResourceIdBridge?: ResourceIdBridge };
    };
    return NativeModules.ResourceIdBridge ?? nativeBridge ?? null;
  } catch {
    return null;
  }
}

type LogEntry = {
  id: number;
  time: string;
  message: string;
  tone: "neutral" | "success" | "warning" | "error";
};

function now() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function HomeScreen() {
  const [resourceId, setResourceId] = useState("");
  const [serviceEnabled, setServiceEnabled] = useState(false);
  const [autoMode, setAutoMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<"idle" | "found" | "missing" | "blocked">("idle");
  const [logs, setLogs] = useState<LogEntry[]>([
    { id: 1, time: now(), message: "Prêt. Saisissez un Resource ID pour commencer.", tone: "neutral" },
  ]);

  const bridge = useMemo(() => getBridge(), []);
  const addLog = (message: string, tone: LogEntry["tone"] = "neutral") => {
    setLogs((current) => [
      { id: Date.now(), time: now(), message, tone },
      ...current,
    ].slice(0, 8));
  };

  const refreshServiceStatus = useCallback(async () => {
    if (!bridge) {
      setServiceEnabled(false);
      return;
    }
    try {
      setServiceEnabled(await bridge.isAccessibilityServiceEnabled());
    } catch {
      setServiceEnabled(false);
    }
  }, [bridge]);

  useEffect(() => {
    const initialRefresh = setTimeout(() => void refreshServiceStatus(), 0);
    const interval = setInterval(refreshServiceStatus, 2500);
    return () => {
      clearTimeout(initialRefresh);
      clearInterval(interval);
    };
  }, [refreshServiceStatus]);

  const openAccessibilitySettings = async () => {
    if (bridge) {
      await bridge.openAccessibilitySettings();
      addLog("Réglages Accessibilité ouverts.", "neutral");
      return;
    }
    if (Platform.OS === "web") {
      addLog("Les réglages Android sont disponibles uniquement dans l’APK.", "warning");
    }
  };

  const detectNow = async () => {
    const cleanId = resourceId.trim();
    if (!cleanId) {
      setLastResult("missing");
      addLog("Resource ID vide : détection annulée.", "warning");
      return;
    }
    setBusy(true);
    setLastResult("idle");
    try {
      if (!bridge) {
        setLastResult("blocked");
        addLog("Aperçu web : le service Android n’est pas disponible.", "warning");
        return;
      }
      if (!serviceEnabled) {
        setLastResult("blocked");
        addLog("Service inaccessible : activez-le dans les réglages Android.", "warning");
        return;
      }
      await bridge.setResourceId(cleanId);
      const clicked = await bridge.detectAndClick();
      setLastResult(clicked ? "found" : "missing");
      addLog(
        clicked ? `Élément trouvé et cliqué : ${cleanId}` : `Élément introuvable : ${cleanId}`,
        clicked ? "success" : "warning",
      );
    } catch (error) {
      setLastResult("blocked");
      addLog(`Erreur native : ${String(error)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleAuto = async () => {
    const cleanId = resourceId.trim();
    if (!cleanId) {
      addLog("Saisissez un Resource ID avant le mode automatique.", "warning");
      return;
    }
    if (!bridge || !serviceEnabled) {
      addLog("Activez d’abord le service d’accessibilité Android.", "warning");
      setLastResult("blocked");
      return;
    }
    try {
      await bridge.setResourceId(cleanId);
      if (autoMode) {
        await bridge.stopAuto();
        setAutoMode(false);
        addLog("Détection automatique arrêtée.", "neutral");
      } else {
        await bridge.startAuto();
        setAutoMode(true);
        addLog(`Détection automatique démarrée pour ${cleanId}.`, "success");
      }
    } catch (error) {
      addLog(`Impossible de modifier le mode automatique : ${String(error)}`, "error");
    }
  };

  const statusLabel = serviceEnabled ? "SERVICE ACTIF" : "SERVICE INACTIF";
  const resultLabel = {
    idle: "En attente d’une détection",
    found: "Élément trouvé et cliqué",
    missing: "Élément introuvable",
    blocked: "Service non disponible",
  }[lastResult];

  return (
    <ScreenContainer className="flex-1" style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={styles.brandMark}>
            <Ionicons name="scan-outline" size={22} color={COLORS.teal} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>ANDROID DIAGNOSTICS / 01</Text>
            <Text style={styles.title}>Resource ID Clicker</Text>
          </View>
          <View style={[styles.liveDot, serviceEnabled && styles.liveDotActive]} />
        </View>

        <View style={styles.introBlock}>
          <Text style={styles.headline}>Détecter. Vérifier. Cliquer.</Text>
          <Text style={styles.subtitle}>
            Pilotez un élément visible sur l’écran Android à partir de son identifiant de ressource.
          </Text>
        </View>

        <View style={styles.statusCard}>
          <View style={[styles.statusIcon, serviceEnabled ? styles.statusIconActive : styles.statusIconInactive]}>
            <Ionicons
              name={serviceEnabled ? "shield-checkmark-outline" : "shield-outline"}
              size={21}
              color={serviceEnabled ? COLORS.green : COLORS.amber}
            />
          </View>
          <View style={styles.statusCopy}>
            <Text style={styles.cardLabel}>ACCESSIBILITY SERVICE</Text>
            <Text style={styles.statusTitle}>{statusLabel}</Text>
            <Text style={styles.statusDescription}>
              {serviceEnabled ? "Prêt à inspecter la fenêtre active." : "Autorisation Android requise pour lire l’écran."}
            </Text>
          </View>
          <Pressable onPress={openAccessibilitySettings} style={styles.smallButton}>
            <Text style={styles.smallButtonText}>{serviceEnabled ? "Réglages" : "Activer"}</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionIndex}>01</Text>
          <Text style={styles.sectionTitle}>IDENTIFIANT CIBLE</Text>
        </View>
        <View style={styles.inputShell}>
          <Ionicons name="code-slash-outline" size={19} color={COLORS.muted} />
          <TextInput
            value={resourceId}
            onChangeText={setResourceId}
            placeholder="com.example.app:id/button"
            placeholderTextColor="#667A98"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          {resourceId.length > 0 && (
            <Pressable onPress={() => setResourceId("")} hitSlop={10}>
              <Ionicons name="close-circle" size={19} color={COLORS.muted} />
            </Pressable>
          )}
        </View>
        <Text style={styles.helperText}>Utilisez l’identifiant complet, y compris le nom du package.</Text>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionIndex}>02</Text>
          <Text style={styles.sectionTitle}>ACTIONS</Text>
        </View>
        <View style={styles.actionRow}>
          <Pressable
            onPress={detectNow}
            disabled={busy}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, busy && styles.disabled]}
          >
            {busy ? <ActivityIndicator color={COLORS.background} /> : <Ionicons name="locate-outline" size={20} color={COLORS.background} />}
            <Text style={styles.primaryButtonText}>{busy ? "Analyse..." : "Détecter et cliquer"}</Text>
          </Pressable>
          <Pressable
            onPress={toggleAuto}
            style={({ pressed }) => [styles.secondaryButton, autoMode && styles.secondaryButtonActive, pressed && styles.pressed]}
          >
            <Ionicons name={autoMode ? "pause-outline" : "repeat-outline"} size={20} color={autoMode ? COLORS.background : COLORS.teal} />
            <Text style={[styles.secondaryButtonText, autoMode && styles.secondaryButtonTextActive]}>
              {autoMode ? "Arrêter" : "Auto"}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.resultCard, lastResult === "found" && styles.resultFound, lastResult === "missing" && styles.resultMissing]}>
          <View style={styles.resultTopLine}>
            <Text style={styles.cardLabel}>DERNIER RÉSULTAT</Text>
            <View style={[styles.resultIndicator, lastResult === "found" && styles.resultIndicatorFound, lastResult === "missing" && styles.resultIndicatorMissing]} />
          </View>
          <Text style={styles.resultTitle}>{resultLabel}</Text>
          <Text style={styles.resultTarget}>{resourceId.trim() || "—"}</Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionIndex}>03</Text>
          <Text style={styles.sectionTitle}>JOURNAL D’EXÉCUTION</Text>
        </View>
        <View style={styles.logPanel}>
          {logs.map((log) => (
            <View key={log.id} style={styles.logRow}>
              <Text style={styles.logTime}>{log.time}</Text>
              <View style={[styles.logDot, log.tone === "success" && styles.logDotSuccess, log.tone === "warning" && styles.logDotWarning, log.tone === "error" && styles.logDotError]} />
              <Text style={[styles.logMessage, log.tone === "success" && styles.logSuccess, log.tone === "warning" && styles.logWarning, log.tone === "error" && styles.logError]} numberOfLines={2}>
                {log.message}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.footerNote}>
          <Ionicons name="information-circle-outline" size={16} color={COLORS.muted} />
          <Text style={styles.footerText}>
            Le service ne lit que l’arbre d’accessibilité de la fenêtre active. Aucun mot de passe ni contenu n’est envoyé à un serveur.
          </Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: COLORS.background },
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, gap: 0 },
  headerRow: { flexDirection: "row", alignItems: "center", marginBottom: 28 },
  brandMark: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#163C44", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#216A6A" },
  headerCopy: { flex: 1, marginLeft: 12 },
  eyebrow: { color: COLORS.teal, fontSize: 10, fontWeight: "700", letterSpacing: 1.5, marginBottom: 4 },
  title: { color: COLORS.text, fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#5B6B83" },
  liveDotActive: { backgroundColor: COLORS.green, shadowColor: COLORS.green, shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  introBlock: { marginBottom: 22 },
  headline: { color: COLORS.text, fontSize: 29, lineHeight: 34, fontWeight: "800", letterSpacing: -0.8, maxWidth: 310 },
  subtitle: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 10, maxWidth: 340 },
  statusCard: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, padding: 14, marginBottom: 26 },
  statusIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  statusIconActive: { backgroundColor: "#123D3A" },
  statusIconInactive: { backgroundColor: "#3C2E17" },
  statusCopy: { flex: 1, marginHorizontal: 11 },
  cardLabel: { color: COLORS.muted, fontSize: 10, letterSpacing: 1.25, fontWeight: "700" },
  statusTitle: { color: COLORS.text, fontSize: 14, fontWeight: "800", marginTop: 3 },
  statusDescription: { color: COLORS.muted, fontSize: 11, marginTop: 3 },
  smallButton: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9, backgroundColor: COLORS.panelRaised, borderWidth: 1, borderColor: COLORS.border },
  smallButtonText: { color: COLORS.teal, fontSize: 11, fontWeight: "800" },
  sectionHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10, marginTop: 2 },
  sectionIndex: { color: COLORS.teal, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  sectionTitle: { color: COLORS.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.6, marginLeft: 9 },
  inputShell: { minHeight: 56, flexDirection: "row", alignItems: "center", backgroundColor: "#0D1523", borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 15 },
  input: { flex: 1, color: COLORS.text, fontSize: 14, marginLeft: 11, paddingVertical: 14 },
  helperText: { color: "#7185A1", fontSize: 11, marginTop: 8, marginBottom: 22 },
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 18 },
  primaryButton: { flex: 1, minHeight: 52, borderRadius: 13, backgroundColor: COLORS.teal, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  primaryButtonText: { color: COLORS.background, fontSize: 13, fontWeight: "900" },
  secondaryButton: { width: 92, minHeight: 52, borderRadius: 13, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.tealDark, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  secondaryButtonActive: { backgroundColor: COLORS.amber, borderColor: COLORS.amber },
  secondaryButtonText: { color: COLORS.teal, fontSize: 13, fontWeight: "900" },
  secondaryButtonTextActive: { color: COLORS.background },
  pressed: { opacity: 0.76, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.65 },
  resultCard: { backgroundColor: COLORS.panel, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16, marginBottom: 26 },
  resultFound: { borderColor: "#1C806E", backgroundColor: "#132D31" },
  resultMissing: { borderColor: "#7A5C23" },
  resultTopLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultIndicator: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#5B6B83" },
  resultIndicatorFound: { backgroundColor: COLORS.green },
  resultIndicatorMissing: { backgroundColor: COLORS.amber },
  resultTitle: { color: COLORS.text, fontSize: 16, fontWeight: "800", marginTop: 10 },
  resultTarget: { color: COLORS.muted, fontSize: 12, marginTop: 5 },
  logPanel: { backgroundColor: "#0D1523", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, paddingVertical: 4, marginBottom: 18 },
  logRow: { flexDirection: "row", alignItems: "center", minHeight: 38, paddingHorizontal: 12 },
  logTime: { width: 62, color: "#637895", fontSize: 10, fontVariant: ["tabular-nums"] },
  logDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#7588A3", marginRight: 9 },
  logDotSuccess: { backgroundColor: COLORS.green },
  logDotWarning: { backgroundColor: COLORS.amber },
  logDotError: { backgroundColor: COLORS.red },
  logMessage: { flex: 1, color: "#A9B9CD", fontSize: 11 },
  logSuccess: { color: "#9DE5CD" },
  logWarning: { color: "#F7D18B" },
  logError: { color: "#FDA4AF" },
  footerNote: { flexDirection: "row", gap: 8, alignItems: "flex-start", paddingHorizontal: 2 },
  footerText: { flex: 1, color: "#7185A1", fontSize: 10, lineHeight: 15 },
});
