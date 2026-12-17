import { createContext, useContext } from 'react';
import { KeyboardAvoidingView, Modal, StyleSheet, View } from 'react-native';

/**
 * Where pop-ups (dropdown lists, Modal / Popup) are drawn. Apps use the system modal. A host such as the
 * Studio's browser preview can provide { portal(element) } to draw them inside its own frame instead.
 */
export const OverlayContext = createContext(null);

export default function Overlay({ visible, onRequestClose, children }) {
  const host = useContext(OverlayContext);
  if (host) return visible ? host.portal(<View style={styles.layer}>{children}</View>) : null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      {/* A pop-up is its own window: it moves above the keyboard itself (e.g. the dropdown's search box). */}
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        {children}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({ layer: { ...StyleSheet.absoluteFillObject, zIndex: 900 }, fill: { flex: 1 } });
