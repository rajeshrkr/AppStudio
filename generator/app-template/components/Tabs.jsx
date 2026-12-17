import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';

/**
 * Tabs (FR-CMP-016). `tabs` = [{ id, title }]; `slots` = { [tabId]: content }.
 * Controlled when `activeTab` + `onTabChange` are given, otherwise keeps its own state.
 */
export default function Tabs({ testID, tabs = [], slots = {}, defaultTab, activeTab, visible = true, responsive = 'all', layoutWidth, style, onTabChange }) {
  const [localTab, setLocalTab] = useState(defaultTab || (tabs[0] && tabs[0].id));
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const current = activeTab || localTab || (tabs[0] && tabs[0].id);

  const select = (id) => {
    setLocalTab(id);
    if (onTabChange) onTabChange({ tabId: id });
  };

  return (
    <View testID={testID} style={[styles.wrapper, container]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.headerScroll} contentContainerStyle={styles.header}>
        {tabs.map((tab) => {
          const active = tab.id === current;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              aria-selected={active}
              onPress={() => select(tab.id)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                {tab.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.body}>{slots[current] || null}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  headerScroll: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  header: { flexDirection: 'row' },
  tab: { paddingVertical: 12, paddingHorizontal: theme.spacing.lg, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: theme.colors.primary },
  tabText: { fontSize: fs(14), color: theme.colors.muted, fontWeight: '500' },
  tabTextActive: { color: theme.colors.primary, fontWeight: '600' },
  body: { padding: theme.spacing.md },
});
