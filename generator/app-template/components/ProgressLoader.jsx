import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { theme } from '../theme/theme';
import { useVisibility } from './useVisibility';
/** Native progress loader. Overlay is modal and can optionally block touches. */
export default function ProgressLoader({ testID, type = 'spinner', message = 'Please wait...', loading = true, progress = 35, color, blockInteraction = false, visible = true, responsive = 'all', layoutWidth, style }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show || !loading) return null;
  const tint = color || theme.colors.primary;
  const body = <View testID={testID} style={[styles.body, style]}>
    {type === 'linear' ? <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, Math.max(0, Number(progress) || 0))}%`, backgroundColor: tint }]} /></View> : <ActivityIndicator color={tint} size="large" />}
    {message ? <Text style={styles.message}>{message}</Text> : null}
  </View>;
  if (type !== 'overlay') return body;
  return <Modal transparent visible animationType="fade" onRequestClose={() => {}}><View style={[styles.backdrop, !blockInteraction && { pointerEvents: 'box-none' }]}>{body}</View></Modal>;
}
const styles = StyleSheet.create({body:{padding:16,alignItems:'center',justifyContent:'center',gap:10},message:{fontSize:13,color:theme.colors.text},track:{height:8,width:'100%',borderRadius:5,backgroundColor:theme.colors.primarySoft,overflow:'hidden'},fill:{height:'100%'},backdrop:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(0,0,0,0.35)'}});
