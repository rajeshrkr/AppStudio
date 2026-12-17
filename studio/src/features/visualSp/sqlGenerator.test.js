import { describe, it, expect } from 'vitest';
import { generateSql, initialModel } from './sqlGenerator';
const model = (blocks, parameters=[]) => ({...initialModel,parameters,blocks});
describe('Visual SP SQL generator',()=>{
 it('generates a single standardized procedure',()=>{const r=generateSql(initialModel);expect(r.errors).toEqual([]);expect(r.sql).toContain('CREATE OR ALTER PROCEDURE MobileCode_ProductionSummary_sp');expect(r.sql).toContain('BEGIN CATCH');});
 it('generates balanced nested IF/ELSE and WHILE',()=>{const r=generateSql(model([{type:'IF',condition:'1 = 1'},{type:'WHILE',condition:'1 = 0'},{type:'END WHILE'},{type:'ELSE'},{type:'END IF'}]));expect(r.errors).toEqual([]);expect(r.sql).toContain('ELSE');});
 it('rejects unbalanced flow',()=>expect(generateSql(model([{type:'ELSE'}])).errors.length).toBeGreaterThan(0));
 it('rejects unknown variables',()=>expect(generateSql(model([{type:'SELECT',table:'Orders',columns:'ID',where:'ID = @Unknown'}])).errors.join(' ')).toContain('@Unknown'));
 it('rejects unsafe expressions',()=>expect(generateSql(model([{type:'DELETE',table:'Orders',where:'ID = 1; DROP TABLE Orders'}])).errors.length).toBeGreaterThan(0));
 it('rejects an empty procedure',()=>expect(generateSql(model([])).errors.length).toBeGreaterThan(0));
});


import { getBlockStructure } from './sqlGenerator';
describe('visual hierarchy and variable validation',()=>{
 it('shows nested branch depth',()=>{
  expect(getBlockStructure([{type:'IF'},{type:'SELECT'},{type:'ELSE'},{type:'SELECT'},{type:'END IF'}]).map(v=>v.depth)).toEqual([0,1,1,1,0]);
 });
 it('rejects SET of an undeclared variable',()=>{
  const model={...initialModel,blocks:[{id:1,type:'SET',variable:'Missing',value:'1'}]};
  expect(generateSql(model).errors.join(' ')).toMatch(/must be declared before SET/);
 });
});

describe('prototype validation regression',()=>{
 it('rejects malformed parameter names without crashing',()=>{const r=generateSql({...initialModel,parameters:[{name:'',type:'INT'}]});expect(r.errors.length).toBeGreaterThan(0);});
 it('rejects an unsupported block type',()=>{const r=generateSql({...initialModel,blocks:[{id:3,type:'EXECUTE'}]});expect(r.errors.join(' ')).toMatch(/unsupported/i);});
});

describe('SQL generation formatting and naming standards',()=>{
 it('aligns nested closing END blocks with their opening statements',()=>{
  const r=generateSql(model([{type:'IF',condition:'1 = 1'},{type:'WHILE',condition:'1 = 0'},{type:'END WHILE'},{type:'END IF'}]));
  expect(r.errors).toEqual([]);
  expect(r.sql).toMatch(/\n            WHILE 1 = 0\n            BEGIN\n            END\n        END/);
 });
 it('rejects duplicate standard prefix or suffix',()=>{
  expect(generateSql({...initialModel,name:'MobileCode_Test_sp'}).errors.join(' ')).toMatch(/prefix/);
 });
});
