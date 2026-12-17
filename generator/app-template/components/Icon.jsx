import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { theme } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useIcon } from '../services/icons';
import { useVisibility } from './useVisibility';

/**
 * Icon (CR-002): a Bootstrap icon drawn as SVG paths. Generated apps embed only the icons they use
 * (services/icons.js); the Studio canvas loads the same icon set. Colour comes from the text colour style.
 */
export function Glyph({ name, size = 20, color = theme.colors.primary }) {
  const glyph = useIcon(name);
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill={color} aria-hidden>
      {(glyph || []).map((p, i) => (
        <Path key={i} d={p.d} fill={color} fillRule={p.fillRule} />
      ))}
    </Svg>
  );
}

export default function Icon({ testID, name, size = 24, label, visible = true, responsive = 'all', layoutWidth, style, onPress }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const glyph = <Glyph name={name} size={size} color={text.color || theme.colors.primary} />;
  if (onPress) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label || name}
        onPress={onPress}
        style={[{ alignSelf: 'flex-start' }, container]}
      >
        {glyph}
      </Pressable>
    );
  }
  return (
    <View testID={testID} accessibilityRole="image" accessibilityLabel={label || name} style={[{ alignSelf: 'flex-start' }, container]}>
      {glyph}
    </View>
  );
}
