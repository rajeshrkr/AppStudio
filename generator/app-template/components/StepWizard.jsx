import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';

/**
 * Step Wizard: a long form split into steps. `steps` = [{ id, title }]; `slots` = { [stepId]: content }.
 * Next checks the fields of the current step first (onValidateStep, the same rules as the Validate step) when
 * `validateSteps` is on. The last step shows the Finish button, which raises onFinish (e.g. the Save action).
 * Controlled when `activeStep` + `onStepChange` are given, otherwise keeps its own state.
 */
export default function StepWizard({
  testID,
  steps = [],
  slots = {},
  activeStep,
  validateSteps = true,
  nextText = 'Next',
  backText = 'Back',
  finishText = 'Submit',
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onStepChange,
  onValidateStep,
  onFinish,
}) {
  const [localStep, setLocalStep] = useState(steps[0] && steps[0].id);
  const [busy, setBusy] = useState(false);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const ids = steps.map((s) => s.id);
  const current = ids.includes(activeStep) ? activeStep : ids.includes(localStep) ? localStep : ids[0];
  const index = Math.max(0, ids.indexOf(current));
  const last = index === steps.length - 1;

  const go = (i) => {
    const step = steps[i];
    if (!step) return;
    setLocalStep(step.id);
    if (onStepChange) onStepChange({ stepId: step.id, index: i });
  };
  const checked = async () => {
    if (!validateSteps || !onValidateStep) return true;
    return (await onValidateStep(current)) !== false;
  };
  const next = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await checked())) return;
      if (last) {
        if (onFinish) await onFinish({ stepId: current, index });
      } else go(index + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID={testID} style={[styles.wrapper, container]}>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: steps.length, now: index + 1 }}>
        {steps.map((s, i) => {
          const done = i < index;
          const active = i === index;
          return (
            <Pressable
              key={s.id}
              disabled={i >= index}
              onPress={() => go(i)}
              accessibilityRole="button"
              accessibilityLabel={`Step ${i + 1}: ${s.title}`}
              style={styles.stepCell}
            >
              <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]}>
                <Text style={[styles.dotText, (done || active) && styles.dotTextOn]}>{done ? '✓' : i + 1}</Text>
              </View>
              <Text style={[styles.stepTitle, active && styles.stepTitleActive]} numberOfLines={1}>
                {s.title}
              </Text>
              {i < steps.length - 1 ? <View style={[styles.bar, done && styles.barDone]} /> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.body}>{slots[current] || null}</View>
      <View style={styles.footer}>
        {index > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => go(index - 1)} style={[styles.btn, styles.btnBack]}>
            <Text style={styles.btnBackText}>{backText}</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Pressable accessibilityRole="button" disabled={busy} onPress={next} style={[styles.btn, styles.btnNext, busy && styles.btnBusy]}>
          <Text style={styles.btnNextText}>{last ? finishText : nextText}</Text>
        </Pressable>
      </View>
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
  track: {
    flexDirection: 'row',
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.altRow,
  },
  stepCell: { flex: 1, alignItems: 'center', minWidth: 0 },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  dotActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary,
  },
  dotDone: { borderColor: '#14b86f', backgroundColor: '#14b86f' },
  dotText: { fontSize: fs(13), fontWeight: '600', color: theme.colors.muted },
  dotTextOn: { color: '#ffffff' },
  stepTitle: {
    fontSize: fs(12),
    color: theme.colors.muted,
    marginTop: 4,
    paddingHorizontal: 2,
  },
  stepTitleActive: { color: theme.colors.primary, fontWeight: '600' },
  bar: {
    position: 'absolute',
    top: 13,
    left: '50%',
    right: '-50%',
    height: 2,
    backgroundColor: theme.colors.border,
  },
  barDone: { backgroundColor: '#14b86f' },
  body: { padding: theme.spacing.md },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnBack: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  btnBackText: { color: theme.colors.text, fontWeight: '600' },
  btnNext: { backgroundColor: theme.colors.primary },
  btnBusy: { opacity: 0.6 },
  btnNextText: { color: '#ffffff', fontWeight: '600' },
});
