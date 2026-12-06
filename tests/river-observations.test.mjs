import test from 'node:test';
import assert from 'node:assert/strict';
import {parseObservationTables} from '../lib/river-observations.mjs';
import {normalizeObservations} from '../lib/water.mjs';

test('reads rendered 10-minute and hourly tables separately across New Year',()=>{
  const heading='■最新観測値2027/01/01 00:10';
  const recent=[['日付','時刻','水位[m]','10分雨量[mm]'],['01/01','00:10','1.99\narrow_upward','0'],['','00:00','1.94','0'],['12/31','23:50','欠測','0'],['','23:40','-0.10','0']];
  const week=[['日付','12/30','12/31'],['観測項目','水位[m]','水位[m]'],['23:00','1.11','1.20'],['23:10','9.00','9.00'],['24:00','欠測','1.94']];
  const {history,hourly,latestLabel}=parseObservationTables({heading,tables:[recent,week]});
  assert.deepEqual(latestLabel,{date:'2027/01/01',time:'00:10'});
  assert.deepEqual(normalizeObservations(history).map(x=>x.value),[-0.1,1.94,1.99]);
  assert.equal(history.at(-1).date,'2026/12/31');
  assert.deepEqual(normalizeObservations(hourly).map(x=>x.value),[1.11,1.2,1.94]);
  assert.throws(()=>parseObservationTables({heading:'',tables:[recent]}),/観測年月日/);
});
