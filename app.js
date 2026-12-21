(()=>{
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2);
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
let dishes=[],plans=[],pending=[],checked=[],users=[],currentUserId='',meal='lunch',date=today(),calYear=0,calMonth=0,shoppingGeneratedDate='',dishFilter='all',baseRev=0;
let mealTimes={lunch:{start:'11:00',end:'14:00'},dinner:{start:'17:00',end:'21:00'}};
const defaultUsers=[{id:'u1',name:'我'},{id:'u2',name:'另一半'}];
const codeKey='familyMenuAccessCode',cloudKey='familyMenuCloud';
const codeDialog=$('#codeDialog'),cloudDialog=$('#cloudDialog');
const getCloud=()=>{try{return JSON.parse(localStorage.getItem(cloudKey)||'null')}catch{return null}};
let cloud=getCloud(),cloudCache=null,backendUrl='';
async function discoverBackend(){
 if(!location.hostname.endsWith('github.io'))return;
 try{const r=await fetch('backend.json?t='+Date.now());const j=await r.json();if(j&&j.url&&/^https:\/\//.test(j.url))backendUrl=j.url.replace(/\/$/,'')}catch(e){}
}
function imgUrl(src){return backendUrl&&typeof src==='string'&&src.startsWith('/data/')?backendUrl+src:src}
function cloudUrl(){return 'https://api.github.com/repos/'+encodeURIComponent(cloud.owner)+'/'+encodeURIComponent(cloud.repo)+'/contents/state.json'}
async function cloudRead(){
 if(cloudCache&&Date.now()-cloudCache.t<1500)return cloudCache.data;
 const r=await fetch(cloudUrl()+'?t='+Date.now(),{headers:{Authorization:'Bearer '+cloud.token,Accept:'application/vnd.github+json'}});
 const j=await r.json().catch(()=>({}));
 if(!r.ok){const e=Error(r.status===404?'数据仓库中没有 state.json':(j.message||'云端读取失败'));e.status=r.status;throw e}
 const raw=new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\s/g,'')),c=>c.charCodeAt(0)));
 const data=JSON.parse(raw);data.rev=j.sha;cloudCache={t:Date.now(),data};return data;
}
async function cloudWrite(value){
 const {rev,...rest}=value;
 const payload={message:'家庭菜单同步 '+new Date().toISOString(),content:btoa(unescape(encodeURIComponent(JSON.stringify(rest,null,2))))};
 if(rev)payload.sha=rev;
 const r=await fetch(cloudUrl(),{method:'PUT',headers:{Authorization:'Bearer '+cloud.token,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:JSON.stringify(payload)});
 const j=await r.json().catch(()=>({}));
 if(!r.ok){const e=Error(j.message||'云端保存失败');e.status=r.status;throw e}
 cloudCache=null;return {ok:true,rev:j.content.sha};
}
async function req(url,data){
 if(cloud&&cloud.token){
  if(url==='/api/image')return {url:'data:'+data.type+';base64,'+data.data};
  if(url==='/api/save')return cloudWrite(data);
  if(url==='/api/state'||url==='/api/settings'||url==='/api/rev'){
   const s=await cloudRead();
   if(url==='/api/state')return {dishes:s.dishes||[],plans:s.plans||[],pending:s.pending||[],rev:s.rev};
   if(url==='/api/settings')return {checked:s.checked||[],mealTimes:s.mealTimes||mealTimes,users:Array.isArray(s.users)&&s.users.length?s.users:defaultUsers,shoppingGeneratedDate:s.shoppingGeneratedDate||'',rev:s.rev};
   return {rev:s.rev};
  }
 }
 const headers={'Content-Type':'application/json'};const code=localStorage.getItem(codeKey)||'';if(code)headers['X-Access-Code']=code;
 const r=await fetch(backendUrl&&url.startsWith('/api/')?backendUrl+url:url,data?{method:'POST',headers,body:JSON.stringify(data)}:{headers});
 const x=await r.json().catch(()=>({}));
 if(!r.ok){const e=Error(x.error||'请求失败');e.status=r.status;if(r.status===401&&!codeDialog.open)codeDialog.showModal();throw e}
 return x;
}
function notice(s){const e=$('#toast');e.textContent=s;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),1800)}
function get(id){return dishes.find(x=>x.id===id)}
function userName(id){return users.find(u=>u.id===id)?.name||id||'未命名用户'}
function peopleNames(value){if(Array.isArray(value))return value.map(v=>typeof v==='string'?v:(v?.name||v?.id)).filter(Boolean);if(typeof value==='string'&&value)return [value];return []}
function planMeal(p){return p.meal||'dinner'}
function planNames(p){return peopleNames(p.selectedBy||p.votedBy||p.addedBy||p.voters)}
const REVIEW_COLORS=['#ff3b6b','#ff7a00','#8b2fff','#00a878','#e600a8','#1a73e8','#c1121f','#0097a7'];
function reviewColor(name){let h=0;for(const c of String(name||''))h=(h*31+c.charCodeAt(0))>>>0;return REVIEW_COLORS[h%REVIEW_COLORS.length]}
const statePayload=()=>({dishes,plans,pending,checked,mealTimes,users,shoppingGeneratedDate,rev:baseRev});
async function loadAll(show=true){
 const [s,x]=await Promise.all([req('/api/state'),req('/api/settings')]);
 dishes=s.dishes||[];plans=s.plans||[];pending=s.pending||[];
 checked=x.checked||[];users=Array.isArray(x.users)&&x.users.length?x.users:defaultUsers;
 if(x.mealTimes)mealTimes={...mealTimes,...x.mealTimes};
 shoppingGeneratedDate=x.shoppingGeneratedDate||'';
 baseRev=s.rev||x.rev||0;
 render();
 if(show)notice('已同步最新菜单');
}
async function persist(msg,mutate){
 if(mutate)mutate();
 for(let attempt=0;attempt<4;attempt++){
  try{const res=await req('/api/save',statePayload());baseRev=res.rev||baseRev;render();notice(msg||'已保存');return true}
  catch(e){
   if(e.status===409&&attempt<3){cloudCache=null;await loadAll(false);if(mutate)mutate();continue}
   notice(e.message);return false;
  }
 }
 notice('同步冲突，已刷新最新数据');await loadAll(false);return false;
}
function renderUserControls(){
 const select=$('#currentUser');select.innerHTML=users.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+'</option>').join('');
 if(!users.some(u=>u.id===currentUserId))currentUserId=users[0]?.id||'';select.value=currentUserId;
}
function renderPending(){
 const box=$('#pendingMenu');
 box.innerHTML=pending.length?pending.map(p=>{const d=get(p.dishId);return '<article class="pending-card"><div><small>待安排 · 点菜人：'+esc(peopleNames(p.selectedBy).join('、')||'未命名')+'</small><strong>'+esc(d?.name||'菜品已删除')+'</strong></div><span><button class="secondary" data-schedule="'+esc(p.id)+'">安排到日历</button><button class="icon-button" data-premove="'+esc(p.id)+'">×</button></span></article>'}).join(''):'<div class="empty">🍽️ 先在菜品卡片中加入想吃的菜，再安排制作日期</div>';
 box.querySelectorAll('[data-schedule]').forEach(b=>b.onclick=()=>openSchedule(b.dataset.schedule));
 box.querySelectorAll('[data-premove]').forEach(b=>b.onclick=()=>persist('已从待安排菜单移除',()=>{pending=pending.filter(x=>x.id!==b.dataset.premove)}));
}
function calDateStr(y,m,d){return y+'-'+pad(m+1)+'-'+pad(d)}
function renderMonth(){
 const first=new Date(calYear,calMonth,1),days=new Date(calYear,calMonth+1,0).getDate(),lead=first.getDay();
 const byDate={};plans.forEach(p=>{(byDate[p.date]=byDate[p.date]||[]).push(p)});
 const monthKey=calYear+'-'+pad(calMonth+1);
 const monthDays=Object.keys(byDate).filter(k=>k.startsWith(monthKey));
 const monthPlans=plans.filter(p=>p.date.startsWith(monthKey));
 $('#calMonth').textContent=calYear+'年'+(calMonth+1)+'月';
 $('#calendarSummary').textContent=monthDays.length?('本月 '+monthDays.length+' 天有安排 · 共 '+monthPlans.length+' 道菜'):'本月还没有安排，点菜后排进日历';
 const cells=[];
 for(let i=0;i<lead;i++)cells.push('<span class="cal-cell empty-cell"></span>');
 for(let d=1;d<=days;d++){
  const ds=calDateStr(calYear,calMonth,d),n=(byDate[ds]||[]).length;
  const cls=['cal-cell'].concat(n?'has-plan':[],ds===today()?'is-today':[],ds===date?'selected':[]).join(' ');
  cells.push('<button type="button" class="'+cls+'" data-cal="'+ds+'" aria-label="'+ds+(n?'，'+n+'道菜安排':'')+'"><span class="cal-num">'+d+'</span>'+(n?'<span class="cal-stars">'+'★'.repeat(Math.min(n,3))+'</span>':'<span class="cal-stars blank">·</span>')+'</button>');
 }
 while(cells.length%7)cells.push('<span class="cal-cell empty-cell"></span>');
 $('#calGrid').innerHTML=cells.join('');
 $('#calGrid').querySelectorAll('[data-cal]').forEach(b=>b.onclick=()=>{date=b.dataset.cal;[calYear,calMonth]=[Number(date.slice(0,4)),Number(date.slice(5,7))-1];render()});
}
function renderCalendar(){
 $('#lunchHours').textContent=mealTimes.lunch.start+'–'+mealTimes.lunch.end;$('#dinnerHours').textContent=mealTimes.dinner.start+'–'+mealTimes.dinner.end;
 document.querySelectorAll('.meal-tab').forEach(b=>b.classList.toggle('active',b.dataset.meal===meal));
 renderMonth();
 const ps=plans.filter(p=>p.date===date&&planMeal(p)===meal),box=$('#calendarPlans');
 $('#calendarHeading').textContent=date+' · '+(meal==='lunch'?'中餐':'晚餐')+'安排';
 box.innerHTML=ps.length?ps.map(p=>{const d=get(p.dishId),names=planNames(p);return '<article class="plan-card"><div class="date-badge"><b>'+esc((p.time||mealTimes[meal].start))+'</b><span>'+(meal==='lunch'?'中餐':'晚餐')+'</span></div><div class="plan-info"><small>'+esc(date)+' · 点菜：'+esc(names.join('、')||'旧计划')+'</small><strong>'+esc(d?.name||'菜品已删除')+'</strong><span class="plan-meta">安排人：'+esc(p.scheduledBy||names[0]||'未记录')+'</span></div><button class="icon-button" data-r="'+esc(p.id)+'">×</button></article>'}).join(''):'<div class="empty" style="grid-column:1/-1">🗓️ 这天还没有'+(meal==='lunch'?'中餐':'晚餐')+'日历安排</div>';
 box.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>persist('日历安排已删除',()=>{plans=plans.filter(x=>x.id!==b.dataset.r)}));
}
function renderReviews(d){
 const rs=Array.isArray(d.reviews)?d.reviews:[];
 return '<div class="review-block"><div class="review-list">'+(rs.length?rs.map(r=>'<div class="review-item" style="color:'+esc(REVIEW_COLORS.includes(r.color)?r.color:reviewColor(r.user))+'"><b>'+esc(r.user||'家人')+'：</b><span>'+esc(r.text)+'</span><button type="button" class="review-del" data-rdel="'+esc(d.id)+'|'+esc(r.id)+'" title="删除点评">×</button></div>').join(''):'')+'</div><div class="review-form"><input data-rinput="'+esc(d.id)+'" placeholder="写一句点评…" maxlength="120" aria-label="写点评"><button type="button" data-radd="'+esc(d.id)+'">点评</button></div></div>';
}
function submitReview(id,input){
 const text=input?.value.trim();if(!text){notice('先写一句点评吧');return}
 const user=users.find(u=>u.id===currentUserId)?.name||'未命名用户';
 persist('点评已保存',()=>{const d=get(id);if(!d)return;d.reviews=(Array.isArray(d.reviews)?d.reviews:[]).concat({id:uid(),user,text,date:today(),color:reviewColor(user)})});
}
function renderDishes(){
 const q=$('#search').value.toLowerCase(),ds=dishes.filter(d=>(d.name||'').toLowerCase().includes(q)&&(dishFilter==='voted'?peopleNames(d.votes).length>0:dishFilter==='pending'?pending.some(p=>p.dishId===d.id):true));$('#dishCount').textContent=dishes.length?'· '+dishes.length+' 道':'';
 $('#dishes').innerHTML=ds.length?ds.map(d=>{const names=peopleNames(d.votes);return '<article class="dish-card"><div class="dish-photo">'+(d.image?'<img src="'+esc(imgUrl(d.image))+'" alt="'+esc(d.name)+'">':'<button type="button" class="photo-empty" data-photo-e="'+esc(d.id)+'">上传菜品图</button>')+'</div><div class="dish-body"><div class="dish-top"><h3>'+esc(d.name)+'</h3><span><button class="icon-button" data-e="'+esc(d.id)+'">✎</button><button class="icon-button" data-d="'+esc(d.id)+'">×</button></span></div><p class="dish-note">'+esc(d.note||'家常味道')+'</p><div class="ingredients">🥬 '+esc((d.ingredients||[]).join('、')||'暂无食材')+'</div><div class="voter-label">已点：'+esc(names.join('、')||'还没人点')+'</div><div class="vote-row">'+users.map(u=>'<button class="vote '+(names.includes(u.name)?'selected':'')+'" data-p="'+esc(d.id)+'" data-person="'+esc(u.id)+'">'+esc(u.name)+' '+(names.includes(u.name)?'♥':'♡')+'</button>').join('')+'<button class="vote add-meal" data-add="'+esc(d.id)+'">加入待安排</button></div>'+renderReviews(d)+'</div></article>'}).join(''):'<div class="empty" style="grid-column:1/-1">🍽️ '+(dishes.length?'没有找到菜品':'添加一道你们爱吃的菜吧')+'</div>';
 $('#dishes').querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>edit(get(b.dataset.e)));$('#dishes').querySelectorAll('[data-photo-e]').forEach(b=>b.onclick=()=>edit(get(b.dataset.photoE)));$('#dishes').querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{if(confirm('确定删除这道菜？'))persist('菜品已删除',()=>{dishes=dishes.filter(x=>x.id!==b.dataset.d);pending=pending.filter(x=>x.dishId!==b.dataset.d)})});
 $('#dishes').querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>toggleVote(b.dataset.p,b.dataset.person));$('#dishes').querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addPending(b.dataset.add));
}
function renderShopping(){
 const box=$('#shopping');if(shoppingGeneratedDate!==today()){box.innerHTML='<div class="empty">🧺 点击“生成今日买菜清单”，只汇总今天已排入日历的餐次</div>';return}
 const map={};plans.filter(p=>p.date===today()).forEach(p=>{const d=get(p.dishId);if(!d)return;(d.ingredients||[]).forEach(i=>{const key=i.trim();if(key){map[key]=map[key]||new Set();map[key].add((planMeal(p)==='lunch'?'中餐':'晚餐')+' · '+(d.name||''))}})});const keys=Object.keys(map).sort();
 box.innerHTML=keys.length?'<div class="shopping-list">'+keys.map(k=>'<label class="shopping-item '+(checked.includes(k)?'checked':'')+'"><input type="checkbox" data-i="'+esc(k)+'" '+(checked.includes(k)?'checked':'')+'><span>'+esc(k)+'</span><small>'+esc([...map[k]].join('、'))+'</small></label>').join('')+'</div>':'<div class="empty">今天还没有已排入日历的餐次</div>';
 box.querySelectorAll('[data-i]').forEach(b=>b.onchange=()=>{const val=b.dataset.i,on=b.checked;persist('购买状态已保存',()=>{checked=on?[...new Set(checked.concat(val))]:checked.filter(x=>x!==val)})});
}
function renderFeatured(){const box=$('#featured');if(!box)return;const picks=dishes.slice(0,3);box.innerHTML='<div class="featured-title"><strong>大家常点</strong><span>点卡片去看菜品</span></div><div class="featured-cards">'+(picks.length?picks.map(d=>'<button class="featured-card" data-feature="'+esc(d.id)+'"><span class="featured-photo">'+(d.image?'<img src="'+esc(imgUrl(d.image))+'" alt="">':'🍽️')+'</span><strong>'+esc(d.name)+'</strong><small>'+esc(peopleNames(d.votes).length?'家人想吃':'家庭菜单')+'</small></button>').join(''):'<button class="featured-empty" id="featureAdd">＋ 添加第一道家常菜</button>')+'</div>';box.querySelectorAll('[data-feature]').forEach(b=>b.onclick=()=>document.querySelector('[data-e="'+CSS.escape(b.dataset.feature)+'"]')?.closest('.dish-card')?.scrollIntoView({behavior:'smooth',block:'center'}));$('#featureAdd')?.addEventListener('click',()=>edit(null))}
function render(){renderUserControls();renderPending();renderCalendar();renderDishes();renderFeatured();renderShopping();$('#pendingCount').textContent=pending.length;const now=new Date();$('#syncFooter').textContent='家庭成员共享同一份菜单 · 已同步 · '+now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})}
const dd=$('#dishDialog'),pd=$('#planDialog'),vd=$('#voteDialog'),td=$('#timeDialog'),ud=$('#userDialog');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('#dishes').addEventListener('click',e=>{
 const add=e.target.closest('[data-radd]');
 if(add){submitReview(add.dataset.radd,$('#dishes [data-rinput="'+CSS.escape(add.dataset.radd)+'"]'));return}
 const del=e.target.closest('[data-rdel]');
 if(del){const [id,rid]=del.dataset.rdel.split('|');persist('点评已删除',()=>{const d=get(id);if(d&&Array.isArray(d.reviews))d.reviews=d.reviews.filter(r=>r.id!==rid)})}
});
$('#dishes').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-rinput]')){e.preventDefault();submitReview(e.target.dataset.rinput,e.target)}});
function edit(d){$('#dishForm').reset();$('#dishId').value=d?.id||'';$('#dishTitle').textContent=d?'编辑菜品':'添加一道菜';$('#dishName').value=d?.name||'';$('#dishIngredients').value=(d?.ingredients||[]).join('、');$('#dishNote').value=d?.note||'';$('#photoHint').textContent=d?.image?'已有照片，选新照片可替换':'选填，最大 8 MB';dd.showModal()}
function addPending(dishId){persist('已加入待安排菜单',()=>{const found=pending.find(p=>p.dishId===dishId);if(found){found.selectedBy=[...new Set(peopleNames(found.selectedBy).concat(users.find(u=>u.id===currentUserId)?.name||'未命名用户'))]}else pending.push({id:uid(),dishId,selectedBy:[users.find(u=>u.id===currentUserId)?.name||'未命名用户'],createdAt:today()})})}
function openSchedule(pendingId){if(!pending.length){notice('待安排菜单为空');return}const chosen=pending.find(p=>p.id===pendingId)||pending[0];$('#planPending').innerHTML=pending.map(p=>{const d=get(p.dishId);return '<option value="'+esc(p.id)+'">'+esc(d?.name||'菜品已删除')+'（点菜：'+esc(peopleNames(p.selectedBy).join('、'))+'）</option>'}).join('');$('#planPending').value=chosen.id;$('#planDate').value=date;$('#planDate').min=today();$('#planMeal').value=meal;$('#planTime').value=mealTimes[meal].start;pd.showModal()}
function toggleVote(dishId,userId){const u=users.find(x=>x.id===userId);if(!u)return;persist('已保存'+u.name+'的点菜',()=>{const d=get(dishId);if(!d)return;const votes=Array.isArray(d.votes)?d.votes:[],existing=votes.some(v=>typeof v==='object'?v.userId===u.id:v===u.name);d.votes=existing?votes.filter(v=>typeof v==='object'?v.userId!==u.id:v!==u.name):votes.concat({userId:u.id,name:u.name})})}
function openVote(){if(!dishes.length)return;$('#voteChoices').innerHTML=users.map(u=>'<div class="vote-person"><h3>'+esc(u.name)+'想吃</h3>'+dishes.map(d=>{const names=peopleNames(d.votes);return '<label class="vote-choice"><input type="checkbox" data-v="'+esc(d.id)+'" data-person="'+esc(u.id)+'" '+(names.includes(u.name)?'checked':'')+'>'+esc(d.name)+'</label>'}).join('')+'</div>').join('');$('#voteChoices').querySelectorAll('[data-v]').forEach(b=>b.onchange=()=>toggleVote(b.dataset.v,b.dataset.person));vd.showModal()}
function userRow(u){return '<div class="user-row"><input data-user-name="'+esc(u?.id||'')+'" value="'+esc(u?.name||'')+'" placeholder="成员称呼" maxlength="40" required><button type="button" class="icon-button" data-user-remove title="删除成员" aria-label="删除成员">×</button></div>'}
function openUsers(){$('#userRows').innerHTML=users.map(userRow).join('');ud.showModal()}
$('#userRows').addEventListener('click',e=>{const b=e.target.closest('[data-user-remove]');if(!b)return;const rows=$('#userRows').querySelectorAll('.user-row');if(rows.length<=1){notice('至少保留一个家庭成员');return}b.closest('.user-row').remove()});
$('#addUser').onclick=()=>{const row=userRow();$('#userRows').insertAdjacentHTML('beforeend',row);$('#userRows').lastElementChild.querySelector('input').focus()};
$('#userForm').onsubmit=e=>{e.preventDefault();const next=[],seen=new Set();$('#userRows').querySelectorAll('[data-user-name]').forEach(input=>{const name=input.value.trim();if(name&&!seen.has(name)){seen.add(name);next.push({id:input.dataset.userName||uid(),name})}});if(!next.length){notice('至少保留一个家庭成员');return}persist('家庭成员已保存',()=>{users=next;currentUserId=users.some(u=>u.id===currentUserId)?currentUserId:users[0].id});ud.close()};
$('#addDish').onclick=()=>edit(null);$('#dishForm').onsubmit=async e=>{e.preventDefault();const id=$('#dishId').value||uid(),old=get(id),file=$('#dishPhoto').files[0],image=old?.image||'';try{if(file){if(file.size>8*1024*1024)throw Error('图片最大 8 MB');const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=no;r.readAsDataURL(file)});image=(await req('/api/image',{type:file.type,data})).url}const d={id,name:$('#dishName').value.trim(),ingredients:$('#dishIngredients').value.split(/[，,、\n]/).map(x=>x.trim()).filter(Boolean),note:$('#dishNote').value.trim(),image,votes:old?.votes||[],reviews:old?.reviews||[],price:old?.price||''};dd.close();persist(old?'菜品已更新':'菜品已添加',()=>{dishes=old?dishes.map(x=>x.id===id?d:x):dishes.concat(d)})}catch(x){notice(x.message)}};
$('#addPlan').onclick=()=>openSchedule();$('#planForm').onsubmit=e=>{e.preventDefault();const item=pending.find(p=>p.id===$('#planPending').value);if(!item){notice('请选择待安排菜品');return}const m=$('#planMeal').value,day=$('#planDate').value;persist('已写入家庭日历',()=>{plans.push({id:uid(),date:day,meal:m,time:$('#planTime').value||mealTimes[m].start,dishId:item.dishId,selectedBy:peopleNames(item.selectedBy),scheduledBy:users.find(u=>u.id===currentUserId)?.name||'未记录'});pending=pending.filter(p=>p.id!==item.id);date=day;[calYear,calMonth]=[Number(day.slice(0,4)),Number(day.slice(5,7))-1]});pd.close()};
$('#search').oninput=render;document.querySelectorAll('.category').forEach(b=>b.onclick=()=>{dishFilter=b.dataset.filter;document.querySelectorAll('.category').forEach(x=>x.classList.toggle('active',x===b));renderDishes()});$('#stickyArrange').onclick=()=>openSchedule();document.querySelectorAll('.nav-item[data-target]').forEach(b=>b.onclick=()=>{document.getElementById(b.dataset.target)?.scrollIntoView({behavior:'smooth'});document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x===b))});$('#navSettings').onclick=()=>openUsers();$('#voteButton').onclick=openVote;$('#editUsers').onclick=openUsers;$('#clearChecked').onclick=()=>persist('已清除购买勾选',()=>{checked=[]});$('#generateShopping').onclick=()=>persist('今日买菜清单已生成',()=>{shoppingGeneratedDate=today()});document.querySelectorAll('.meal-tab').forEach(b=>b.onclick=()=>{meal=b.dataset.meal;render()});$('#currentUser').onchange=e=>{currentUserId=e.target.value;render()};
$('#calPrev').onclick=()=>{calMonth--;if(calMonth<0){calMonth=11;calYear--}renderMonth()};$('#calNext').onclick=()=>{calMonth++;if(calMonth>11){calMonth=0;calYear++}renderMonth()};$('#calToday').onclick=()=>{date=today();[calYear,calMonth]=[Number(date.slice(0,4)),Number(date.slice(5,7))-1];render()};
$('#editTimes').onclick=()=>{for(const m of ['lunch','dinner']){$('#'+m+'Start').value=mealTimes[m].start;$('#'+m+'End').value=mealTimes[m].end}td.showModal()};$('#timeForm').onsubmit=e=>{e.preventDefault();const next={};for(const m of ['lunch','dinner']){const start=$('#'+m+'Start').value,end=$('#'+m+'End').value;if(start>=end){notice('结束时间必须晚于开始时间');return}next[m]={start,end}}td.close();persist('餐段时间已保存',()=>{mealTimes=next})};
$('#codeForm').onsubmit=async e=>{e.preventDefault();localStorage.setItem(codeKey,$('#accessCode').value.trim());codeDialog.close();try{await loadAll(false);notice('访问口令已验证')}catch(x){localStorage.removeItem(codeKey);notice(x.message)}};
function openCloud(){const c=getCloud();$('#cloudOwner').value=c?.owner||'ming25494';$('#cloudRepo').value=c?.repo||'family-menu-data';$('#cloudToken').value=c?.token||'';cloudDialog.showModal()}
$('#cloudSetup').onclick=openCloud;
$('#cloudForm').onsubmit=async e=>{e.preventDefault();cloud={owner:$('#cloudOwner').value.trim(),repo:$('#cloudRepo').value.trim(),token:$('#cloudToken').value.trim()};localStorage.setItem(cloudKey,JSON.stringify(cloud));cloudCache=null;cloudDialog.close();try{await loadAll(false);notice('已连接 GitHub 云端')}catch(x){notice(x.message)}};
$('#cloudDisconnect').onclick=()=>{cloud=null;localStorage.removeItem(cloudKey);cloudCache=null;cloudDialog.close();notice('已断开云端，改用本机服务')};
const init=async()=>{const d=new Date();date=today();calYear=d.getFullYear();calMonth=d.getMonth();await discoverBackend();const tryLoad=n=>loadAll(false).catch(e=>{if(n>0)setTimeout(()=>tryLoad(n-1),1200);else notice(e.message)});tryLoad(2)};init();
setInterval(async()=>{if(codeDialog.open||cloudDialog.open||document.querySelector('dialog[open]'))return;if(document.activeElement&&document.activeElement.matches('[data-rinput],#search'))return;try{const r=await req('/api/rev');if(String(r.rev)!==String(baseRev))await loadAll(false)}catch(e){}},3000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){req('/api/rev').then(r=>{if(String(r.rev)!==String(baseRev))loadAll(false)}).catch(()=>{})}});
})();
