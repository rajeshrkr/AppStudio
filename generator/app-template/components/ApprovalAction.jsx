import { View, useWindowDimensions } from 'react-native';
import Accept from './Accept';
import Reject from './Reject';
export default function ApprovalAction({testID,acceptText='Accept',rejectText='Reject',acceptStatus='APPROVED',rejectStatus='REJECTED',requireRejectReason=true,confirmMessage='Confirm this action?',onAccept,onReject,style,...rest}){
 const {width}=useWindowDimensions();
 return <View testID={testID} style={[{flexDirection:width<360?'column':'row',gap:10},style]}><View style={{flex:1}}><Accept {...rest} text={acceptText} statusValue={acceptStatus} confirmMessage={confirmMessage} onPress={onAccept}/></View><View style={{flex:1}}><Reject {...rest} text={rejectText} statusValue={rejectStatus} requireReason={requireRejectReason} confirmMessage={confirmMessage} onPress={onReject}/></View></View>;
}
