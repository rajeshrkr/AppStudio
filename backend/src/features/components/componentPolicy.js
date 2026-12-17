'use strict';
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');
const ADAPTER_TYPES = Object.freeze({ TextInput:'TextBox', Label:'DisplayField' });
function walk(list, path='/components', out=[]) {
  (list||[]).forEach((node,i)=>{const ptr=`${path}/${i}`;out.push({node,ptr});walk(node.children,`${ptr}/children`,out);Object.entries(node.slots||{}).forEach(([slot,children])=>walk(children,`${ptr}/slots/${slot}`,out));});
  return out;
}
async function publishedComponents(ctx) {
  const result=await executeProcedure('MobileCode_Component_List_sp',[param.bit('PublishedOnly',true)],ctx);
  return result.recordsets[0]||[];
}
function checkDesignComponents(design, rows, prefix='') {
  const approved=new Map(rows.filter(r=>r.PublishStatus==='Published').map(r=>[Number(r.ComponentID),r]));
  const errors=[];
  for(const {node,ptr} of walk(design?.components)) {
    const path=`${prefix}${ptr}`;
    if(!Number.isSafeInteger(node.masterComponentId)||node.masterComponentId<=0) {errors.push({field:`${path}/masterComponentId`,message:'Only Admin-published master components may be used.'});continue;}
    const row=approved.get(node.masterComponentId);
    if(!row){errors.push({field:`${path}/masterComponentId`,message:'Master component is not published or no longer available.'});continue;}
    const expected=ADAPTER_TYPES[row.AdapterKey]||row.AdapterKey;
    if(node.type!==expected) errors.push({field:`${path}/type`,message:'Component adapter does not match its published master definition.'});
    if(node.masterComponentVersion != null && Number(node.masterComponentVersion)!==Number(row.VersionNumber)) errors.push({field:`${path}/masterComponentVersion`,message:'Pinned master component version does not match ComponentID.'});
    if(row.SourceType==='ThirdParty') errors.push({field:`${path}/masterComponentId`,message:'Third-party components require an installed and verified native adapter before use.'});
  }
  return errors;
}
async function assertApprovedDesign(design,ctx){const errors=checkDesignComponents(design,await publishedComponents(ctx));if(errors.length)throw AppError.badRequest('Screen contains unapproved components.',errors);}
module.exports={walk,publishedComponents,checkDesignComponents,assertApprovedDesign};
