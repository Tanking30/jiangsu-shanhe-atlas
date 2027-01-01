import test from 'node:test';
import assert from 'node:assert/strict';
import { mapResourceIssue, resourceKey } from '../src/lib/map-resources.mjs';

test('地形连接失败与道路瓦片失败分开提示，取消请求不报资源故障', () => {
  assert.equal(mapResourceIssue({sourceId:'elevation',error:new Error('Failed to fetch')}), 'terrain');
  assert.equal(mapResourceIssue({error:{url:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/6/53/25.png'}}), 'terrain');
  assert.equal(mapResourceIssue({sourceId:'openmaptiles',error:new Error('Failed to fetch')}), 'basemap');
  assert.equal(mapResourceIssue({error:{name:'AbortError'}}), null);
});

test('恢复事件仅清除同一资源故障，其他瓦片加载成功不能掩盖缺块', () => {
  const failed = {sourceId:'openmaptiles',tile:{tileID:{key:'tile-a'}}};
  const other = {sourceId:'openmaptiles',tile:{tileID:{key:'tile-b'}}};
  const pending = new Map([[resourceKey(failed),'basemap']]);
  pending.delete(resourceKey(other));
  assert.equal(pending.size,1);
  pending.delete(resourceKey({...failed,tile:{tileID:{key:'tile-a'},state:'loaded'}}));
  assert.equal(pending.size,0);
});
