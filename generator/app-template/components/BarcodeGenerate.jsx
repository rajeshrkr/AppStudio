import {useMemo} from 'react';
import {Text, View} from 'react-native';
import Svg, {Rect} from 'react-native-svg';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import {theme} from '../theme/theme';
import {useVisibility} from './useVisibility';

function barcodeGeometry(value, format) {
  const captured={};
  const renderer={
    init:()=>{},
    render:(data)=>{captured.encodings=data;}
  };
  try { JsBarcode(renderer,String(value),{format,displayValue:false,margin:0}); }
  catch { return null; }
  const encodings=captured.encodings || [];
  const bits=encodings.map(x=>x.data).join('');
  return bits ? bits : null;
}
export default function BarcodeGenerate({testID,label='Code',value='DEMO123',format='qr',size=180,showValue=true,enabled=true,visible=true,responsive='all',layoutWidth,style}) {
 const show=useVisibility(visible,responsive,layoutWidth);
 const data=String(value??'');
 const qr=useMemo(()=>{try{return data&&format==='qr'?QRCode.create(data,{errorCorrectionLevel:'M'}).modules:null;}catch{return null;}},[data,format]);
 const bars=useMemo(()=>format!=='qr'&&data?barcodeGeometry(data,format):null,[data,format]);
 if(!show)return null;
 const dimension=Math.max(100,Math.min(320,Number(size)||180));
 return <View testID={testID} style={[{alignItems:'center',padding:12,backgroundColor:theme.colors.surface,borderRadius:10},style]} accessibilityLabel={`${label}: ${data}`}>
  <Text style={{color:theme.colors.heading,fontWeight:'600',marginBottom:8}}>{label}</Text>
  {qr?<Svg width={dimension} height={dimension} viewBox={`-4 -4 ${qr.size+8} ${qr.size+8}`}><Rect x={-4} y={-4} width={qr.size+8} height={qr.size+8} fill="#fff"/>{Array.from({length:qr.size*qr.size},(_,i)=>qr.data[i]?<Rect key={i} x={i%qr.size} y={Math.floor(i/qr.size)} width={1} height={1} fill="#000"/>:null)}</Svg>
  :bars?<Svg width={dimension} height={Math.max(60,dimension*.4)} viewBox={`0 0 ${bars.length} 60`}><Rect width={bars.length} height={60} fill="#fff"/>{[...bars].map((b,i)=>b==='1'?<Rect key={i} x={i} y={3} width={1} height={54} fill="#000"/>:null)}</Svg>
  :<Text style={{color:'#b42318'}}>Invalid or empty value for selected format.</Text>}
  {showValue&&!!data&&<Text selectable style={{marginTop:8,color:theme.colors.text,textAlign:'center'}}>{data}</Text>}
 </View>;
}
