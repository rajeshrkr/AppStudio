'use strict';
const PROCEDURES=['MobileCode_Visitor_Login_sp','MobileCode_Visitor_EmployeeList_sp','MobileCode_Visitor_CreatePass_sp','MobileCode_Visitor_Transition_sp','MobileCode_Visitor_PassList_sp','MobileCode_Visitor_NavigationMasters_sp','MobileCode_Visitor_AssignNavigation_sp','MobileCode_Visitor_DemoLinks_sp'];
const val=id=>({type:'component',id,property:'value'});
function build(title,route,fields,actions,{connectionId,masters,schema='dbo'}){
 const components=[{id:'title',type:'Text',name:'heading',masterComponentId:masters.Text,props:{text:title,variant:'heading1'}}];
 for(const [id,label,type='TextBox'] of fields)components.push({id,type,name:id,masterComponentId:masters[type],props:type==='TextBox'?{label,placeholder:label}:{label,placeholder:label}});
 const dataSources=[],workflows=[];
 for(const a of actions){const btn='btn_'+a.key,ds='ds_'+a.key,wf='wf_'+a.key;components.push({id:btn,type:'Button',name:btn,masterComponentId:masters.Button,props:{text:a.label,variant:'primary',fullWidth:true},events:{onPress:wf}});dataSources.push({id:ds,kind:'gateway',operationId:`${connectionId}:${schema}.${a.sp}`,inputs:a.params.map(([param,id,constant])=>({param,from:id?val(id):{type:'literal',value:constant}})),outputs:[],loadOn:'manual'});workflows.push({id:wf,name:a.label,start:'call',nodes:[{id:'call',action:'CallDataSource',args:{dataSourceId:ds},next:'ok',onError:'err'},{id:'ok',action:'ShowMessage',args:{kind:'toast',message:'Request completed. Refresh the visitor list to view updated status.'}},{id:'err',action:'ShowMessage',args:{kind:'alert',title:'Request failed',message:{type:'formula',expr:'error.message'}}}]});}
 // Studio-native reusable controls, visible in both designer and preview.
 if(route==='visitor-security') {
   const beforeActions=components.findIndex(c=>c.id==='btn_create');
   const controls=[
     {id:'employeePicker',type:'Dropdown',name:'Employee',masterComponentId:masters.Dropdown,props:{placeholder:'Select employee',options:{source:'static',items:[{value:'101',label:'Employee 101 (demo)'},{value:'102',label:'Employee 102 (demo)'}]}}},
     {id:'gatePicker',type:'Dropdown',name:'Entry gate',masterComponentId:masters.Dropdown,props:{placeholder:'Select entry gate',options:{source:'static',items:[{value:'1',label:'Main Gate'},{value:'2',label:'North Gate'}]}}},
     {id:'buildingPicker',type:'Dropdown',name:'Destination building',masterComponentId:masters.Dropdown,props:{placeholder:'Select building',options:{source:'static',items:[{value:'1',label:'Administration Block'},{value:'2',label:'Production Block'}]}}},
     {id:'factoryMap',type:'IndoorNavigationMap',name:'Common Factory Route',masterComponentId:masters.IndoorNavigationMap,props:{title:'Factory route preview',originLabel:'Main Gate',destinationLabel:'Administration Block',height:240,markers:[{x:12,y:75,label:'Main Gate',type:'origin'},{x:78,y:25,label:'Administration',type:'destination'}],routePoints:[{x:12,y:75},{x:35,y:75},{x:35,y:25},{x:78,y:25}]}},
     {id:'navigationQr',type:'BarcodeGenerate',name:'Navigation QR',masterComponentId:masters.BarcodeGenerate,props:{label:'Visitor navigation link (set from Gate In response)',format:'qr',value:'https://example.invalid/visitor/navigation/demo',size:160,showValue:false}}
   ];
   components.splice(beforeActions,0,...controls);
   // Replace manual numeric ID textboxes with selectable values.
   for(const [oldId,newId] of [['employeeId','employeePicker'],['gateId','gatePicker'],['locationId','buildingPicker']]) {
     const old=components.findIndex(c=>c.id===oldId);if(old>=0)components.splice(old,1);
     for(const ds of dataSources)for(const input of ds.inputs||[])if(input.from?.id===oldId)input.from.id=newId;
   }
 }
 return {schemaVersion:'1.2',screen:{title,routeName:route,isInitial:route==='visitor-security',parameters:[],events:{onLoad:null,onFocus:null}},variables:[],components,dataSources,workflows};
}
const screens=[
{key:'security',name:'Visitor Security Registration',description:'Register visitors, select gate and destination, issue gate-in QR.',start:true,build:opts=>build('Security · Visitor Registration','visitor-security',[['visitorName','Visitor name'],['mobile','Mobile number'],['employeeId','Employee ID'],['purpose','Purpose'],['securityCode','Security user code'],['passId','Pass ID'],['gateId','Entry gate ID'],['locationId','Destination building ID']], [{key:'create',label:'Create Visitor Pass',sp:'MobileCode_Visitor_CreatePass_sp',params:[['VisitorName','visitorName'],['MobileNo','mobile'],['EmployeeID','employeeId'],['Purpose','purpose'],['CreatedBy','securityCode']]},{key:'route',label:'Assign Factory Route',sp:'MobileCode_Visitor_AssignNavigation_sp',params:[['PassID','passId'],['GateID','gateId'],['LocationID','locationId'],['UserCode','securityCode']]},{key:'gatein',label:'Confirm Gate In',sp:'MobileCode_Visitor_Transition_sp',params:[['PassID','passId'],['Action',null,'GATE_IN'],['UserCode','securityCode']]}],opts)},
{key:'employee',name:'Visitor Employee Meeting',description:'Accept visitor, start and end meeting.',start:false,build:opts=>build('Employee · Visitor Meeting','visitor-employee',[['passId','Visitor Pass ID'],['employeeCode','Employee user code']], [{key:'accept',label:'Accept Meet In',sp:'MobileCode_Visitor_Transition_sp',params:[['PassID','passId'],['Action',null,'ACCEPT'],['UserCode','employeeCode']]},{key:'start',label:'Start Meeting',sp:'MobileCode_Visitor_Transition_sp',params:[['PassID','passId'],['Action',null,'MEETING_START'],['UserCode','employeeCode']]},{key:'end',label:'End Meeting',sp:'MobileCode_Visitor_Transition_sp',params:[['PassID','passId'],['Action',null,'MEETING_END'],['UserCode','employeeCode']]}],opts)},
{key:'checkout',name:'Visitor Security Gate Out',description:'Gate out and activate feedback link.',start:false,build:opts=>build('Security · Gate Out','visitor-checkout',[['passId','Visitor Pass ID'],['securityCode','Security user code']], [{key:'out',label:'Confirm Gate Out',sp:'MobileCode_Visitor_Transition_sp',params:[['PassID','passId'],['Action',null,'GATE_OUT'],['UserCode','securityCode']]}],opts)}
];
module.exports={PROCEDURES,screens};
