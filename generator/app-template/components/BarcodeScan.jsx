import {useState} from 'react';
import {Pressable, Text, View, Platform} from 'react-native';
import {CameraView, useCameraPermissions} from 'expo-camera';
import {theme} from '../theme/theme';
import {useVisibility} from './useVisibility';
export default function BarcodeScan({testID,label='Scan code',scanType='both',enabled=true,visible=true,responsive='all',layoutWidth,style,onChange,onScan}) {
 const show=useVisibility(visible,responsive,layoutWidth);
 const [permission,requestPermission]=useCameraPermissions();
 const [active,setActive]=useState(false);
 const [last,setLast]=useState('');
 if(!show)return null;
 const types=scanType==='qr'?['qr']:scanType==='barcode'?['code39','code128','ean13','ean8','upc_a','upc_e','itf14']:['qr','code39','code128','ean13','ean8','upc_a','upc_e','itf14'];
 const scanned=({data,type})=>{if(!active)return;setActive(false);setLast(String(data));onChange?.(String(data));onScan?.({value:String(data),type});};
 return <View testID={testID} style={[{padding:12,borderRadius:10,backgroundColor:theme.colors.surface},style]}>
 <Text style={{fontWeight:'600',color:theme.colors.heading,marginBottom:8}}>{label}</Text>
 {Platform.OS==='web'?<Text style={{color:theme.colors.muted}}>Camera scanning is available on Android/iOS. Studio preview does not activate the camera.</Text>
 :active&&permission?.granted?<CameraView style={{width:'100%',height:240}} facing="back" barcodeScannerSettings={{barcodeTypes:types}} onBarcodeScanned={scanned}/>
 :<Text style={{color:theme.colors.muted}}>{permission?.granted?'Camera ready.':'Camera permission required to scan.'}</Text>}
 {Platform.OS!=='web'&&<Pressable disabled={!enabled} accessibilityRole="button" onPress={async()=>{if(active){setActive(false);return;}const result=permission?.granted?permission:await requestPermission();if(result?.granted)setActive(true);}} style={{marginTop:10,minHeight:44,borderRadius:8,backgroundColor:theme.colors.primary,alignItems:'center',justifyContent:'center',opacity:enabled?1:.5}}><Text style={{color:'#fff',fontWeight:'600'}}>{active?'Stop scanning':'Open scanner'}</Text></Pressable>}
 {!!last&&<Text selectable style={{color:theme.colors.text,marginTop:8}}>Scanned: {last}</Text>}
 </View>;
}
