'use strict';
const MODULES=[["login", "Operator Login", "Access", "MobileCode_SF_Login_sp"], ["dashboard", "Factory Command Center", "Overview", "MobileCode_SF_Dashboard_sp"], ["production", "Production Shift Entry", "Production", "MobileCode_SF_Production_sp"], ["production-plan", "Production Planning", "Production", "MobileCode_SF_ProductionPlan_sp"], ["quality", "Quality Inspection", "Quality", "MobileCode_SF_Quality_sp"], ["quality-hold", "Quality Hold Approval", "Quality", "MobileCode_SF_QualityHold_sp"], ["maintenance", "Breakdown Tickets", "Maintenance", "MobileCode_SF_Maintenance_sp"], ["workorder", "Maintenance Work Orders", "Maintenance", "MobileCode_SF_WorkOrder_sp"], ["inventory", "Inventory Balance", "Inventory", "MobileCode_SF_Inventory_sp"], ["transfer", "Material Transfer", "Inventory", "MobileCode_SF_Transfer_sp"], ["safety", "Safety Observations", "Safety", "MobileCode_SF_Safety_sp"], ["permit", "Work Permit", "Safety", "MobileCode_SF_Permit_sp"], ["energy", "Energy Monitoring", "Utilities", "MobileCode_SF_Energy_sp"], ["dispatch", "Dispatch Orders", "Logistics", "MobileCode_SF_Dispatch_sp"], ["fleet", "Fleet Status", "Logistics", "MobileCode_SF_Fleet_sp"], ["approval", "Pending Approvals", "Workflow", "MobileCode_SF_Approval_sp"], ["alerts", "Plant Alerts", "Monitoring", "MobileCode_SF_Alerts_sp"], ["reports", "Shift Performance Report", "Reports", "MobileCode_SF_Reports_sp"], ["team", "Shift Team Roster", "People", "MobileCode_SF_Team_sp"], ["settings", "My Preferences", "Profile", "MobileCode_SF_Profile_sp"]];
const PROCEDURES=[...MODULES.map(m=>m[3]),'MobileCode_SF_QualityException_Create_sp','MobileCode_SF_Case_Decide_sp','MobileCode_SF_Case_List_sp','MobileCode_SF_Operations_KPI_sp','MobileCode_SF_Case_History_sp'];
const screens=MODULES.map(([key,name,group,sp],index)=>({key,name,description:group+' · SmartFactory 360',start:index===0,build:({connectionId,masters,schema='dbo'})=>{const c=(id,property='value')=>({type:'component',id,property});const components=[{id:'heading',type:'Text',name:'heading',masterComponentId:masters.Text,props:{text:name,variant:'heading1'}},{id:'subtitle',type:'Text',name:'subtitle',masterComponentId:masters.Text,props:{text:'SMARTFACTORY 360  /  '+group.toUpperCase(),variant:'caption'}},{id:'plant',type:'TextBox',name:'plant',masterComponentId:masters.TextBox,props:{label:'Plant code',placeholder:'PLANT01'}},{id:'reference',type:'TextBox',name:'reference',masterComponentId:masters.TextBox,props:{label:'Reference / record ID',placeholder:'Optional reference'}},{id:'value',type:'TextBox',name:'value',masterComponentId:masters.TextBox,props:{label:'Value / remarks',placeholder:'Enter value or remarks'}},{id:'load',type:'Button',name:'load',masterComponentId:masters.Button,props:{text:'Load '+name,variant:'primary',fullWidth:true},events:{onPress:'wf_load'}},{id:'save',type:'Button',name:'save',masterComponentId:masters.Button,props:{text:'Save mock transaction',variant:'secondary',fullWidth:true},events:{onPress:'wf_save'}}];const ds=(id,mode)=>({id,kind:'gateway',operationId:connectionId+':'+schema+'.'+sp,inputs:[{param:'PlantCode',from:c('plant')},{param:'ReferenceNo',from:c('reference')},{param:'InputValue',from:c('value')},{param:'Action',from:{type:'literal',value:mode}}],outputs:[],loadOn:'manual'});const wf=(id,dsId,label)=>({id,name:label,start:'call',nodes:[{id:'call',action:'CallAndCheck',args:{dataSourceId:dsId,onSuccess:'toast',onFailure:'alert',successTitle:label+' completed',failureTitle:label+' failed'}}]});return {schemaVersion:'1.2',screen:{title:name,routeName:key,isInitial:index===0,parameters:[],events:{onLoad:null,onFocus:null}},variables:[],components,dataSources:[ds('ds_load','LIST'),ds('ds_save','SAVE')],workflows:[wf('wf_load','ds_load','Load'),wf('wf_save','ds_save','Save')]};}}));

const makeWorkflowScreen=(key,name,sp,fields,actions)=>({key,name,description:'Workflow · SmartFactory 360',start:false,build:({connectionId,masters,schema='dbo'})=>{
 const components=[{id:'heading',type:'Text',name:'heading',masterComponentId:masters.Text,props:{text:name,variant:'heading1'}},{id:'subtitle',type:'Text',name:'subtitle',masterComponentId:masters.Text,props:{text:'SMARTFACTORY 360 / LIVE MOCK WORKFLOW',variant:'caption'}},...fields.map(f=>({id:f.id,type:'TextBox',name:f.id,masterComponentId:masters.TextBox,props:{label:f.label,placeholder:f.hint||''}})),...actions.map(a=>({id:'btn_'+a.id,type:'Button',name:'btn_'+a.id,masterComponentId:masters.Button,props:{text:a.label,variant:a.id==='load'?'secondary':'primary',fullWidth:true},events:{onPress:'wf_'+a.id}}))];
 if(key==='case-list') components.push({id:'case_results',type:'CardList',name:'caseResults',masterComponentId:masters.CardList,props:{title:'Recent workflow cases',titleField:'Description',subtitleField:'CaseType',descriptionField:'SourceRef',statusField:'CaseStatus',rightField:'CaseID',keyField:'CaseID',layout:'card',emptyText:'No cases for the selected plant.'}});
 if(key==='case-history') components.push({id:'history_results',type:'CardList',name:'historyResults',masterComponentId:masters.CardList,props:{title:'Case event timeline',titleField:'EventName',subtitleField:'Actor',descriptionField:'Notes',rightField:'EventOn',keyField:'EventID',statusField:'EventName',layout:'card',emptyText:'No history found.'}});
 if(key==='operations-kpi') components.push({id:'kpi_results',type:'CardList',name:'workflowKpis',masterComponentId:masters.CardList,props:{title:'Workflow summary',titleField:'SummaryTitle',subtitleField:'SummaryDetails',descriptionField:'PendingLabel',statusField:'StatusLabel',rightField:'TotalCases',keyField:'PlantCode',layout:'card',emptyText:'Refresh to load KPIs.'}});
 const dataSources=actions.map(a=>({id:'ds_'+a.id,kind:'gateway',operationId:connectionId+':'+schema+'.'+sp,inputs:Object.entries(a.params).map(([param,value])=>({param,from:typeof value==='string'&&value.startsWith('$')?{type:'component',id:value.slice(1),property:'value'}:{type:'literal',value}})),outputs:key==='case-history'?[{resultSet:1,path:'$',target:{component:'history_results',property:'rows'}}]:key==='case-list'?[{resultSet:1,path:'$',target:{component:'case_results',property:'rows'}}]:key==='operations-kpi'?[{resultSet:1,path:'$',target:{component:'kpi_results',property:'rows'}}]:[],loadOn:'manual'}));
 const workflows=actions.map(a=>({id:'wf_'+a.id,name:a.label,start:'call',nodes:[{id:'call',action:'CallAndCheck',args:{dataSourceId:'ds_'+a.id,onSuccess:'toast',onFailure:'alert',successTitle:a.label+' completed',failureTitle:a.label+' failed'}}]}));
 return {schemaVersion:'1.2',screen:{title:name,routeName:key,isInitial:false,parameters:[],events:{onLoad:null,onFocus:(key==='case-list'||key==='operations-kpi'||key==='case-history')?'wf_load':null}},variables:[],components,dataSources,workflows};
}});
const wfFields=[{id:'plant',label:'Plant code',hint:'PLANT01'},{id:'actor',label:'Operator / approver',hint:'operator01'}];
screens.push(makeWorkflowScreen('exception-create','Raise Quality Exception','MobileCode_SF_QualityException_Create_sp',[...wfFields,{id:'source',label:'Production reference',hint:'SHIFT-001'},{id:'description',label:'Exception description',hint:'Describe defect'}],[{id:'raise',label:'Raise quality hold',params:{PlantCode:'$plant',SourceRef:'$source',Description:'$description',Actor:'$actor',CreateMaintenance:0}},{id:'inspect',label:'Raise hold + maintenance inspection',params:{PlantCode:'$plant',SourceRef:'$source',Description:'$description',Actor:'$actor',CreateMaintenance:1}}]));
screens.push(makeWorkflowScreen('case-decide','Quality Hold Decisions','MobileCode_SF_Case_Decide_sp',[{id:'caseId',label:'Case ID',hint:'Enter numeric Case ID'},{id:'actor',label:'Approver',hint:'manager01'},{id:'notes',label:'Decision notes',hint:'Reason / comment'}],['APPROVE','REJECT','COMPLETE'].map(v=>({id:v.toLowerCase(),label:v==='COMPLETE'?'Mark completed':v==='APPROVE'?'Approve case':'Reject case',params:{CaseID:'$caseId',Decision:v,Actor:'$actor',Notes:'$notes'}}))));

// Increment 95: decision screen shows live case data and refreshes it after a successful decision.
const decisionScreen=screens.find(s=>s.key==='case-decide');
const originalDecisionBuild=decisionScreen.build;
decisionScreen.build=(ctx)=>{
 const design=originalDecisionBuild(ctx);
 design.components.splice(2,0,{id:'plant',type:'TextBox',name:'plant',masterComponentId:ctx.masters.TextBox,props:{label:'Plant code for live cases',placeholder:'PLANT01',value:'PLANT01'}});
 design.components.push({id:'decision_cases',type:'CardList',name:'decisionCases',masterComponentId:ctx.masters.CardList,props:{title:'Current quality / maintenance cases',titleField:'Description',subtitleField:'CaseType',descriptionField:'SourceRef',statusField:'CaseStatus',rightField:'CaseID',keyField:'CaseID',layout:'card',emptyText:'No cases found. Check plant code.'}});
 design.components.push({id:'btn_refresh',type:'Button',name:'btn_refresh',masterComponentId:ctx.masters.Button,props:{text:'Refresh case status',variant:'secondary',fullWidth:true},events:{onPress:'wf_refresh'}});
 design.dataSources.push({id:'ds_cases',kind:'gateway',operationId:ctx.connectionId+':'+(ctx.schema||'dbo')+'.MobileCode_SF_Case_List_sp',inputs:[{param:'PlantCode',from:{type:'component',id:'plant',property:'value'}},{param:'CaseType',from:{type:'literal',value:''}}],outputs:[{resultSet:1,path:'$',target:{component:'decision_cases',property:'rows'}}],loadOn:'manual'});
 design.workflows.push({id:'wf_refresh',name:'Refresh current cases',start:'refresh',nodes:[{id:'refresh',action:'Refresh',args:{dataSourceId:'ds_cases'},onError:'refresh_error'},{id:'refresh_error',action:'ShowMessage',args:{kind:'alert',title:'Refresh failed',message:'Unable to load workflow cases.'}}]});
 for(const workflow of design.workflows.filter(w=>['wf_approve','wf_reject','wf_complete'].includes(w.id))){
  const call=workflow.nodes.find(n=>n.id==='call');
  if(call){call.next='refresh_after_decision';workflow.nodes.push({id:'refresh_after_decision',action:'Refresh',args:{dataSourceId:'ds_cases'},onError:'refresh_error'},{id:'refresh_error',action:'ShowMessage',args:{kind:'alert',title:'Decision saved',message:'The decision was saved, but refreshing the case list failed. Use Refresh case status.'}});}
 }
 design.screen.events.onFocus='wf_refresh';
 return design;
};
screens.push(makeWorkflowScreen('case-list','Quality and Maintenance Cases','MobileCode_SF_Case_List_sp',[{id:'plant',label:'Plant code',hint:'PLANT01'},{id:'caseType',label:'Case type (optional)',hint:'QUALITY_HOLD or MAINTENANCE'}],[{id:'load',label:'Load cases',params:{PlantCode:'$plant',CaseType:'$caseType'}}]));
screens.push(makeWorkflowScreen('operations-kpi','Operations Workflow KPIs','MobileCode_SF_Operations_KPI_sp',[{id:'plant',label:'Plant code',hint:'PLANT01'}],[{id:'load',label:'Refresh workflow KPIs',params:{PlantCode:'$plant'}}]));
screens.push(makeWorkflowScreen('case-history','Case Event History','MobileCode_SF_Case_History_sp',[{id:'caseId',label:'Case ID',hint:'Numeric Case ID'}],[{id:'load',label:'Load event history',params:{CaseID:'$caseId'}}]));
// Increment 97: dedicated history presentation using the published CardList component.
const historyScreen=screens.find(s=>s.key==='case-history');
const historyBaseBuild=historyScreen.build;
historyScreen.build=(ctx)=>{
 const d=historyBaseBuild(ctx);
 const history=d.components.find(c=>c.id==='history_results');
 history.props={...history.props,title:'Case audit timeline · newest first',titleField:'EventName',subtitleField:'Actor',descriptionField:'Notes',statusField:'EventStatus',rightField:'EventOn',keyField:'EventID',layout:'card',emptyText:'Enter a valid case ID and load its history.'};
 d.components.splice(2,0,{id:'history_help',type:'Text',name:'historyHelp',masterComponentId:ctx.masters.Text,props:{text:'Enter a case ID to inspect the complete approval and maintenance audit trail. The newest event appears first.',variant:'caption'}});
 d.screen.events.onFocus=null; // avoid running a missing/blank CaseID when first opening screen
 return d;
};

// Increment 98: bind every KPI result set to a separate reusable CardList tile.
const kpiScreen=screens.find(s=>s.key==='operations-kpi');
const originalKpiBuild=kpiScreen.build;
kpiScreen.build=(ctx)=>{
 const d=originalKpiBuild(ctx);
 const metrics=[
  ['pending','Pending approvals',2],
  ['quality','Quality holds',3],
  ['maintenance','Maintenance requests',4]
 ];
 for(const [key,title,resultSet] of metrics){
  const id='kpi_'+key;
  d.components.push({id,type:'CardList',name:id,masterComponentId:ctx.masters.CardList,props:{title,titleField:'MetricName',subtitleField:'MetricDetail',descriptionField:'MetricCode',statusField:'MetricStatus',rightField:'MetricValue',keyField:'MetricCode',layout:'card',emptyText:'No metric returned.'}});
  d.dataSources[0].outputs.push({resultSet,path:'$',target:{component:id,property:'rows'}});
 }
 const plant=d.components.find(c=>c.id==='plant');
 if(plant)plant.props.value='PLANT01';
 return d;
};

module.exports={PROCEDURES,screens};
