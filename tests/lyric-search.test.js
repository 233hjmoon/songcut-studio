const {test} = require("node:test");
const assert = require("node:assert/strict");
test("long recording can match hour timestamps without falling back to line order",()=>{
 const e=prepare({original:"[01:02:03.007]标记",translation:"[01:02:03.007]译文"});
 assert.deepEqual(fillPlan([{time:"00:12.10"},{time:"01:02:03.007"}],e),[{index:1,text:"译文"}]);
});
const {prepare,fillPlan} = require("../lyric-search.js");
const input = {original:"[ti:演示]\r\n[00:12:95]甲&nbsp;行\n[00:15.521]乙\n[00:20.320]丙",
  translation:"[00:12.950]译甲\n[00:20.32]译丙\n[00:15.520]偏一毫秒"};
test("imported millisecond times and missing translations stay aligned",()=>{
 const e=prepare(input);
 assert.deepEqual(e.rows.map(v=>v.time),["00:12.95","00:15.521","00:20.320"]);
 assert.equal(e.rows[0].text,"甲 行");
 assert.deepEqual(e.rows.map(v=>v.translation),["译甲","","译丙"]);
 assert.equal(e.missed,1);
});
test("fill never overwrites existing lyrics or translations",()=>{
 const e=prepare(input);
 const old=[{time:"00:20.32",text:"原丙",translation:""},{time:"00:12.95",text:"原甲",translation:"手工译文"}];
 const snapshot=JSON.stringify(old);
 assert.deepEqual(fillPlan(old,e),[{index:0,text:"译丙"}]);
 assert.equal(JSON.stringify(old),snapshot);
 assert.deepEqual(fillPlan(old.concat(old),e),[]);
});
test("untimed lyrics are explicitly estimated and cannot be matched to an existing timeline",()=>{
 const e=prepare({original:"首行\n尾行"});
 assert.equal(e.timed,false);
 assert.deepEqual(e.rows.map(v=>v.time),["00:00.00","00:05.00"]);
 assert.deepEqual(fillPlan([],e),[]);
 assert.throws(()=>prepare({original:"[ti:仅标题]"}));
 assert.throws(()=>prepare({original:"a\n".repeat(1001)}));
});
