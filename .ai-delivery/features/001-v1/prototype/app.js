// 原型数据：全部写死，不连后端。原型中的“今天”固定为 2026-12-01（北京时间）。
var TODAY = '2026-12-01';
var RULES = {
  R1:'提前提醒天数可填 0–365 的整数（已定：全部按推荐，第 2 轮）',
  R2:'字段长度：合同名称、对方单位最多 100 字，负责人最多 20 字（已定：全部按推荐，第 2 轮）',
  R3:'到期日期允许早于今天，保存后立即为“已过期”，并给出提示（已定：全部按推荐，第 2 轮）',
  R4:'合同名称 + 对方单位与已有合同相同时允许保存，但提示可能重复（已定：全部按推荐，第 2 轮）',
  R5:'删除需二次确认，删除后不可恢复（已定：全部按推荐，第 2 轮）',
  R6:'“已处理”可以撤销，撤销后按当前到期日期恢复提醒（已定：全部按推荐，第 2 轮）',
  R7:'只有“快到期 / 已过期”状态的合同可以标记已处理；今日清单、合同列表、合同详情均可操作（已定：全部按推荐，第 2 轮）',
  R8:'当天标记已处理后，该条仍保留在今日清单中并显示为“已处理”，不从当天清单移除（已定：全部按推荐，第 2 轮）',
  R9:'当天检查（09:00）之后新登记或修改的合同不加入当天已生成的清单，次日检查时纳入（已定：全部按推荐，第 2 轮）',
  R10:'发送失败后每 10 分钟自动重试一次，直到当天 23:59；重试时去掉期间已标记已处理或已删除的合同（已定：全部按推荐，第 2 轮）',
  R11:'页面发送状态除“已发送 / 发送失败”外，还显示“待检查（09:00 前）”“今日无提醒，不发送”“发送失败，等待重试”（已定：全部按推荐，第 2 轮）',
  R12:'群消息为 Markdown 格式，按“已过期 / 快到期”分组，不 @ 负责人、不附系统页面链接；超过企业微信单条长度时拆成多条连续发送（已定：全部按推荐，第 2 轮）',
  R13:'排序：今日清单已过期在前（过期天数多的在前），快到期在后（剩余天数少的在前）；合同列表默认按到期日期从近到远，每页 20 条（已定：全部按推荐，第 2 轮）',
  R14:'合同列表用一个搜索框同时匹配合同名称、对方单位、负责人，与状态筛选同时生效（已定：全部按推荐，第 2 轮）'
};
var BASE = [
  {id:1,name:'办公楼租赁合同',party:'上海华茂置业有限公司',owner:'王敏',due:'2026-11-20',days:30,handled:false},
  {id:2,name:'打印机租赁及维保合同',party:'上海印通办公设备有限公司',owner:'李娜',due:'2026-11-28',days:7,handled:false},
  {id:3,name:'云服务器采购合同',party:'杭州云启科技有限公司',owner:'张伟',due:'2026-12-01',days:15,handled:false},
  {id:4,name:'保洁服务合同',party:'上海洁美物业服务有限公司',owner:'李娜',due:'2026-12-05',days:7,handled:false},
  {id:5,name:'法律顾问服务协议',party:'北京衡正律师事务所',owner:'王敏',due:'2026-12-20',days:30,handled:false},
  {id:6,name:'员工体检服务合同',party:'上海康宁健康管理有限公司',owner:'陈晨',due:'2027-03-31',days:30,handled:false},
  {id:7,name:'办公软件许可协议',party:'深圳数联软件有限公司',owner:'张伟',due:'2026-11-15',days:30,handled:true},
  {id:8,name:'快递服务框架协议',party:'上海迅达物流有限公司',owner:'陈晨',due:'2027-01-10',days:0,handled:false},
  {id:9,name:'门禁系统维保合同',party:'上海安居智能科技有限公司',owner:'刘洋',due:'2026-12-10',days:14,handled:true}
];
function manyData(){
  var names=['设备租赁合同','IT 运维服务合同','食堂餐饮服务合同','车辆租赁合同','绿植养护合同','安保服务合同','网络专线合同','软件维保协议','培训服务合同','广告投放合同'];
  var parties=['上海','杭州','苏州','南京','北京','深圳'],owners=['王敏','李娜','张伟','陈晨','刘洋','赵磊'];
  var out=BASE.slice();
  for(var i=0;i<58;i++){
    var d=new Date(Date.UTC(2026,11,1)); d.setUTCDate(d.getUTCDate()+((i*7)%80)-30);
    out.push({id:100+i,name:names[i%10]+'（'+(2024+i%3)+'-'+(i+1)+'）',party:parties[i%6]+['恒信','联创','佳和','启明','鼎盛'][i%5]+'有限公司',owner:owners[i%6],due:d.toISOString().slice(0,10),days:[7,15,30,60][i%4],handled:i%9===0});
  }
  return out;
}
function param(k){var m=new RegExp('[?&]'+k+'=([^&]*)').exec(location.search);return m?decodeURIComponent(m[1]):null}
var SCN = param('s')||'normal';
var CONTRACTS = SCN==='many'?manyData():SCN==='empty'?BASE.filter(function(c){return c.id===6||c.id===8||c.id===7}):BASE.slice();
if(SCN==='nocontract') CONTRACTS=[];
function dd(a,b){return Math.round((Date.parse(a)-Date.parse(b))/86400000)}
function addDays(s,n){var d=new Date(Date.parse(s));d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function status(c){
  if(c.handled) return {k:'handled',t:'已处理'};
  var left=dd(c.due,TODAY);
  if(left<0) return {k:'overdue',t:'已过期（已过 '+(-left)+' 天）',n:-left};
  if(left<=c.days) return {k:'soon',t:'快到期（还剩 '+left+' 天）',n:left};
  return {k:'normal',t:'未到提醒期'};
}
function todayList(){
  if(SCN==='before') return [];
  var l=CONTRACTS.filter(function(c){var s=status(c).k;return s==='overdue'||s==='soon'});
  l.sort(function(a,b){var sa=status(a),sb=status(b);if(sa.k!==sb.k)return sa.k==='overdue'?-1:1;return sa.k==='overdue'?sb.n-sa.n:sa.n-sb.n});
  return l;
}
function byId(id){for(var i=0;i<CONTRACTS.length;i++)if(CONTRACTS[i].id==id)return CONTRACTS[i];return BASE[0]}
function esc(s){return String(s).replace(/[&<>"]/g,function(x){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]})}
function tbd(r){return '<span class="tbd" title="'+esc(r+'：'+RULES[r])+'">已定 '+r+'</span>'}
function tag(c){var s=status(c);return '<span class="tag '+s.k+'">'+s.t+'</span>'}
function link(href){return href+(href.indexOf('?')>=0?'&':'?')+'s='+SCN}
function toast(t){var e=document.getElementById('toast');e.textContent=t;e.style.display='block';clearTimeout(e._t);e._t=setTimeout(function(){e.style.display='none'},2200)}
function confirmBox(title,body,okText,danger,onOk){
  var m=document.getElementById('mask');
  m.innerHTML='<div class="modal"><h3>'+title+'</h3><div>'+body+'</div><div class="ft"><button class="btn" id="mc">取消</button><button class="btn '+(danger?'danger solid':'primary')+'" id="mo">'+okText+'</button></div></div>';
  m.classList.add('show');
  document.getElementById('mc').onclick=function(){m.classList.remove('show')};
  document.getElementById('mo').onclick=function(){m.classList.remove('show');onOk()};
}
var SCENES={index:[['normal','正常（已发送）'],['fail','发送失败'],['before','09:00 前（待检查）'],['empty','今日无提醒'],['many','数据很多'],['nocontract','还没有合同']],
  contracts:[['normal','正常'],['many','数据很多'],['nocontract','还没有合同']]};
function chrome(active){
  var sc=SCENES[active]||SCENES.contracts;
  var bar='<div class="proto-bar"><b>原型场景：</b>'+sc.map(function(s){return '<a href="?s='+s[0]+'" class="'+(SCN===s[0]?'on':'')+'">'+s[1]+'</a>'}).join('')+
    '<span class="spacer"></span><span>原型数据写死；“今天”= '+TODAY+'；绿框“已定 R#”为意图之外、已由产品负责人确定的规则，见 <a href="'+link('rules.html')+'" style="border:0;padding:0">补充规则清单</a></span></div>';
  var nav='<header class="top"><div class="logo">📅 合同到期提醒</div><nav>'+
    '<a href="'+link('index.html')+'" class="'+(active==='index'?'active':'')+'">今日提醒</a>'+
    '<a href="'+link('contracts.html')+'" class="'+(active==='contracts'?'active':'')+'">合同列表</a>'+
    '<a href="'+link('wecom-message.html')+'" class="'+(active==='wecom'?'active':'')+'">群消息样例</a></nav>'+
    '<div class="right">公司内网 · 无需登录 · 今天 2026-12-01（周二）</div></header>';
  document.getElementById('chrome').innerHTML=bar+nav;
}
