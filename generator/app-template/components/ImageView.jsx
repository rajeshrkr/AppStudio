import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';
import { resourceSource, useResourceVersion } from '../services/resources';

const RATIOS = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '3:4': 3 / 4, '2:1': 2 };

/**
 * Image (CR-002): a project asset ("resource:<key>", packaged with the app), or a picture from a data source (an
 * http(s) URL or a PNG / JPEG / WebP data URL, e.g. a photo saved by a stored procedure), with a placeholder when
 * empty or failing.
 */
const RESOURCE = /^resource:([a-z][a-z0-9_]{0,59})$/;
const DATA_IMAGE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/;
export default function ImageView({
  testID,
  source,
  alt,
  aspectRatio = '16:9',
  resizeMode = 'cover',
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  useResourceVersion(); // Studio: the asset arrives after the screen is drawn
  const [failed, setFailed] = useState(false);
  // A previously failed photo must be retried when the bound employee or URL changes.
  useEffect(() => { setFailed(false); }, [source]);
  if (!show) return null;
  const { container } = splitStyle(style);
  const asset = typeof source === 'string' ? RESOURCE.exec(source) : null;
  const uri = !asset && typeof source === 'string' && (/^https?:\/\//.test(source) || DATA_IMAGE.test(source)) ? source : null;
  const picture = asset ? resourceSource(asset[1]) : uri ? { uri } : null;
  const frame = [styles.frame, { aspectRatio: RATIOS[aspectRatio] || RATIOS['16:9'] }, container];
  const body =
    picture && !failed ? (
      <Image source={picture} accessibilityLabel={alt} resizeMode={resizeMode} onError={() => setFailed(true)} style={styles.image} />
    ) : (
      <View style={styles.placeholder}>
        <Glyph name="image" size={28} color={theme.colors.muted} />
        <Text style={styles.placeholderText}>{failed ? 'Image not available' : 'No image'}</Text>
      </View>
    );
  if (onPress) {
    return (
      <Pressable testID={testID} accessibilityRole="imagebutton" accessibilityLabel={alt} onPress={onPress} style={frame}>
        {body}
      </Pressable>
    );
  }
  return (
    <View testID={testID} accessibilityRole="image" accessibilityLabel={alt} style={frame}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden', borderRadius: theme.radius, backgroundColor: theme.colors.altRow, marginVertical: theme.spacing.sm },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  placeholderText: { color: theme.colors.muted, fontSize: fs(12) },
});
