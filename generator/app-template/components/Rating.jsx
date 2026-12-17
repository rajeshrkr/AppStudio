import { theme } from '../theme/theme';
import { ui, useResponsiveComponent } from './responsiveDesign';
import { Pressable, Text, View } from 'react-native';
import { useVisibility } from './useVisibility';
export default function Rating({testID,label='Rate this',value=0,maxRating=5,allowHalf=false,readOnly=false,showValue=true,enabled=true,visible=true,responsive='all',layoutWidth,style,onChange}){
 const {contentWidth}=useResponsiveComponent();
 const show=useVisibility(visible,responsive,layoutWidth);if(!show)return null;
 const max=Math.max(1,Math.min(10,Math.round(Number(maxRating)||5)));const current=Number(value)||0;const starSize=Math.max(26,Math.min(ui.minTouch,Math.floor(contentWidth/max)));
 return <View testID={testID} style={[{paddingVertical:8},style]}><Text style={{color:theme.colors.heading,marginBottom:5}}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}>{Array.from({length:max},(_,i)=>{const n=i+1;const amount=Math.max(0,Math.min(1,current-i));return <Pressable key={i} disabled={readOnly||!enabled} accessibilityRole="button" accessibilityLabel={`Rate ${n} of ${max}`} accessibilityState={{disabled:readOnly||!enabled,selected:current===n}} onPress={()=>onChange?.(n)} onLongPress={()=>allowHalf&&onChange?.(n-0.5)} style={{minWidth:starSize,minHeight:ui.minTouch,justifyContent:'center',alignItems:'center'}}><Text style={{fontSize:Math.min(32,starSize-4),color:amount>0?'#d89111':theme.colors.border}}>{amount>=1?'★':amount>=0.5?'⯪':'☆'}</Text></Pressable>})}{showValue&&<Text style={{marginLeft:8,color:theme.colors.muted}}>{current} / {max}</Text>}</View></View>;
}
