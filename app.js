const $=id=>document.getElementById(id);
const loginView=$('loginView'),appView=$('appView');
const CFG=window.APP_CONFIG||{};
const configured=!!CFG.SUPABASE_URL&&!CFG.SUPABASE_URL.startsWith('ใส่')&&!!CFG.SUPABASE_PUBLISHABLE_KEY&&!CFG.SUPABASE_PUBLISHABLE_KEY.startsWith('ใส่');
const sb=configured?window.supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_PUBLISHABLE_KEY):null;
const BUCKET='student-files',MAX_SIZE=10*1024*1024;
const ALLOWED={'application/pdf':'pdf','image/jpeg':'image','image/png':'image','application/msword':'other','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'other'};
let me=null,isAdmin=false,myProfile=null,studentRecords=[],editingId=null,docs=[];

function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2800)}
const fmtDate=d=>new Date(d).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'numeric'});
const fmtTime=d=>new Date(d).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
function fmtWhen(d){const x=new Date(d),n=new Date(),day=v=>new Date(v.getFullYear(),v.getMonth(),v.getDate()).getTime();const diff=Math.round((day(n)-day(x))/864e5);if(diff===0)return 'วันนี้ '+fmtTime(d);if(diff===1)return 'เมื่อวาน';return fmtDate(d)}
function fmtSize(b){if(b==null)return 'ไม่ระบุ';if(b<1024)return b+' B';if(b<1048576)return Math.round(b/1024)+' KB';if(b<1073741824)return (b/1048576).toFixed(1)+' MB';return (b/1073741824).toFixed(2)+' GB'}
function toEmail(u){return u.includes('@')?u.toLowerCase():u.toLowerCase()+'@'+(CFG.EMAIL_DOMAIN||'studentspace.app')}
function initial(name){return (name||'').replace(/^(นางสาว|นาย|นาง|น\.ส\.)\s*/,'').charAt(0)||'น'}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function errMsg(e){return e&&e.message?e.message:'เกิดข้อผิดพลาด'}

/* ---------- Auth ---------- */
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const username=$('studentId').value.trim(),password=$('password').value.trim();
 if(!username||!password)return;
 if(!sb){toast('ยังไม่ได้ตั้งค่า config.js (Project URL / Publishable key)');return}
 const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
 const {data,error}=await sb.auth.signInWithPassword({email:toEmail(username),password});
 btn.disabled=false;
 if(error){toast(/invalid login/i.test(error.message)?'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง':'เข้าสู่ระบบไม่สำเร็จ: '+error.message);return}
 await enterApp(data.session.user);
});
async function enterApp(user){
 me=user;
 const {data:role}=await sb.from('user_roles').select('role').eq('user_id',user.id).maybeSingle();
 isAdmin=role?.role==='admin';
 loginView.classList.add('hidden');appView.classList.remove('hidden');
 $('adminPanel').classList.toggle('hidden',!isAdmin);
 $('adminFileTools').classList.toggle('hidden',!isAdmin);
 $('topTitle').textContent=isAdmin?'จัดการระบบ':'ภาพรวม';
 document.querySelector('.side-label').textContent=isAdmin?'เมนูผู้ดูแลระบบ':'เมนูหลัก';
 showPage('profile');
 toast(isAdmin?'เข้าสู่ระบบผู้ดูแลระบบแล้ว':'เข้าสู่ระบบเรียบร้อย');
 await loadAll();
}
function leaveApp(){
 me=null;isAdmin=false;myProfile=null;docs=[];studentRecords=[];
 appView.classList.add('hidden');loginView.classList.remove('hidden');$('password').value='';
 $('adminPanel').classList.add('hidden');$('adminFileTools').classList.add('hidden');
}
$('logoutBtn').onclick=async()=>{if(sb)await sb.auth.signOut();leaveApp()};
if(sb){
 sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT')setTimeout(leaveApp,0)});
 sb.auth.getSession().then(({data})=>{if(data.session)enterApp(data.session.user)});
}
$('togglePass').onclick=()=>{const p=$('password');p.type=p.type==='password'?'text':'password';$('togglePass').textContent=p.type==='password'?'แสดง':'ซ่อน'};
$('forgot').onclick=e=>{e.preventDefault();toast('กรุณาติดต่อผู้ดูแลระบบเพื่อรีเซ็ตรหัสผ่าน')};

/* ---------- Navigation ---------- */
function showPage(page){$('profilePage').classList.toggle('hidden',page!=='profile');$('filesPage').classList.toggle('hidden',page!=='files');document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('topTitle').textContent=page==='profile'?(isAdmin?'จัดการข้อมูลนักศึกษา':'ภาพรวม'):'คลังเอกสาร';}
document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>showPage(b.dataset.page));

/* ---------- Load + render ---------- */
async function loadAll(){
 await loadProfile();
 await Promise.all([loadDocs(),loadActivity(),isAdmin?loadStudents():Promise.resolve()]);
}
async function loadProfile(){
 const {data,error}=await sb.from('student_profiles').select('*').eq('user_id',me.id).maybeSingle();
 if(error){toast('โหลดข้อมูลไม่สำเร็จ: '+error.message);return}
 myProfile=data;renderProfile();
}
function renderProfile(){
 const p=myProfile||{full_name:'',student_code:''};
 const name=isAdmin?'ผู้ดูแลระบบ':(p.full_name||'นักศึกษา');
 $('welcomeName').textContent=name;
 ['profileName','infoName'].forEach(x=>$(x).textContent=p.full_name||'-');
 ['profileId','infoId'].forEach(x=>$(x).textContent=p.student_code||'-');
 $('infoLevel').textContent=p.education_level||'-';
 $('infoDept').textContent=p.department||'-';
 $('infoYear').textContent=p.year_level||'-';
 $('infoEmail').textContent=p.email||me?.email||'-';
 $('infoPhone').textContent=p.phone||'-';
 $('infoSchool').textContent=p.school||'-';
 const ch=initial(p.full_name||p.student_code);
 $('profileAvatar').textContent=ch;$('miniAvatar').textContent=ch;
}
async function loadDocs(){
 const {data,error}=await sb.from('student_documents').select('*').order('created_at',{ascending:false});
 if(error){toast('โหลดเอกสารไม่สำเร็จ: '+error.message);return}
 docs=data||[];renderDocs();
}
function renderDocs(){
 const body=$('fileRows');body.innerHTML='';
 docs.forEach(d=>{
  const type=ALLOWED[d.mime_type]||'other';
  const ext=(d.file_name.split('.').pop()||'').toUpperCase().slice(0,4);
  const tr=document.createElement('tr');tr.dataset.type=type;
  const c1=document.createElement('td'),ic=el('span','file-icon '+(type==='pdf'?'pdf':type==='image'?'image':'doc'),type==='pdf'?'PDF':type==='image'?'JPG':(ext==='DOCX'?'DOC':ext||'FILE'));
  c1.appendChild(ic);c1.appendChild(el('b',null,d.file_name));tr.appendChild(c1);
  tr.appendChild(el('td',null,type==='pdf'?'PDF Document':type==='image'?'Image':(/word/.test(d.mime_type||'')?'Word Document':'เอกสาร')));
  tr.appendChild(el('td',null,fmtDate(d.created_at)));
  tr.appendChild(el('td',null,fmtSize(d.file_size)));
  const st=document.createElement('td');st.appendChild(el('span','file-status','จัดเก็บแล้ว'));tr.appendChild(st);
  const act=document.createElement('td');
  const dl=el('button','mini-action','ดาวน์โหลด'),del=el('button','mini-action danger','ลบ');
  dl.onclick=()=>downloadDoc(d);del.onclick=()=>deleteDoc(d);
  act.appendChild(dl);act.appendChild(document.createTextNode(' '));act.appendChild(del);tr.appendChild(act);
  body.appendChild(tr);
 });
 $('statDocs').textContent=String(docs.length).padStart(2,'0');
 $('fileCountText').textContent='แสดงเอกสาร '+docs.length+' รายการ';
 const used=docs.reduce((s,d)=>s+(d.file_size||0),0);
 const num=document.querySelector('.storage-number');num.firstChild.textContent=fmtSize(used)+' ';
 document.querySelector('.progress i').style.width=Math.min(100,used/(5*1073741824)*100)+'%';
 applyFilters();
}
const ICONS={upload:['↑','mint'],download:['↓','lavender'],delete:['✕','peach'],update:['✎','lavender'],add:['▣','peach']};
const ACTION_TH={upload:'อัปโหลดเอกสาร',download:'ดาวน์โหลดเอกสาร',delete:'ลบเอกสาร',update:'แก้ไขข้อมูลส่วนตัว',add:'เพิ่มข้อมูล'};
async function loadActivity(){
 const {data,error}=await sb.from('activity_logs').select('*').eq('owner_id',me.id).order('created_at',{ascending:false}).limit(5);
 const {count}=await sb.from('activity_logs').select('*',{count:'exact',head:true}).eq('owner_id',me.id);
 if(error){toast('โหลดกิจกรรมไม่สำเร็จ: '+error.message);return}
 $('statLogs').textContent=String(count||0).padStart(2,'0');
 const a=$('activityList'),h=$('historyList');a.innerHTML='';h.innerHTML='';
 if(!data.length){a.appendChild(el('small','muted','ยังไม่มีกิจกรรม'));h.appendChild(el('small','muted','ยังไม่มีประวัติการจัดการไฟล์'));return}
 data.slice(0,3).forEach(l=>{
  const [i,c]=ICONS[l.action]||['•','mint'];
  const row=el('div','activity');row.appendChild(el('span','activity-icon '+c,i));
  const w=document.createElement('div');w.appendChild(el('b',null,ACTION_TH[l.action]||l.action));w.appendChild(el('small',null,l.description||''));row.appendChild(w);
  row.appendChild(el('time',null,fmtWhen(l.created_at)));a.appendChild(row);
 });
 data.forEach(l=>{
  const [i,c]=ICONS[l.action]||['•','mint'];
  const row=el('div','history-row');row.appendChild(el('span','activity-icon '+c,i));
  const w=document.createElement('div');w.appendChild(el('b',null,(ACTION_TH[l.action]||l.action)+(l.description?' '+l.description:'')));
  w.appendChild(el('small',null,fmtDate(l.created_at)+' · '+fmtTime(l.created_at)+' น.'));row.appendChild(w);
  row.appendChild(el('span','history-done','สำเร็จ'));h.appendChild(row);
 });
}
async function logActivity(action,description,document_id=null){
 await sb.from('activity_logs').insert({owner_id:me.id,action,description,document_id});
 loadActivity();
}

/* ---------- Edit own profile ---------- */
$('editProfile').onclick=()=>{$('editModal').classList.remove('hidden');$('editName').value=$('profileName').textContent;$('editId').value=$('profileId').textContent};
$('closeModal').onclick=()=>$('editModal').classList.add('hidden');
$('saveProfile').onclick=async()=>{
 const n=$('editName').value.trim(),id=$('editId').value.trim();
 if(!n||!id){toast('กรุณากรอกข้อมูลให้ครบ');return}
 if(!myProfile){toast('ไม่พบข้อมูลโปรไฟล์ของบัญชีนี้');return}
 const {error}=await sb.from('student_profiles').update({full_name:n,student_code:id,updated_at:new Date().toISOString()}).eq('user_id',me.id);
 if(error){toast(/duplicate|unique/i.test(error.message)?'รหัสนักศึกษานี้ถูกใช้แล้ว':'บันทึกไม่สำเร็จ: '+error.message);return}
 $('editModal').classList.add('hidden');toast('บันทึกข้อมูลเรียบร้อย');
 await loadProfile();logActivity('update','ปรับปรุงข้อมูลส่วนตัว');
};

/* ---------- Files: upload / download / delete ---------- */
function pickFile(){$('fileInput').value='';$('fileInput').click()}
$('uploadBtn').onclick=pickFile;
$('adminAddFile').onclick=()=>{if(isAdmin)pickFile()};
$('fileInput').addEventListener('change',async e=>{
 const f=e.target.files[0];if(!f||!me)return;
 if(!ALLOWED[f.type]){toast('รองรับเฉพาะไฟล์ PDF, JPG, PNG, DOC, DOCX');return}
 if(f.size>MAX_SIZE){toast('ไฟล์ใหญ่เกิน 10 MB');return}
 const safe=f.name.replace(/[^\w.\-]+/g,'_');
 const path=`${me.id}/${crypto.randomUUID()}-${safe}`;
 toast('กำลังอัปโหลด...');
 const {error:upErr}=await sb.storage.from(BUCKET).upload(path,f,{contentType:f.type});
 if(upErr){toast('อัปโหลดไม่สำเร็จ: '+upErr.message);return}
 const {data,error}=await sb.from('student_documents').insert({owner_id:me.id,file_name:f.name,storage_path:path,mime_type:f.type,file_size:f.size,document_category:ALLOWED[f.type]}).select().single();
 if(error){await sb.storage.from(BUCKET).remove([path]);toast('บันทึกข้อมูลไม่สำเร็จ: '+error.message);return}
 toast('อัปโหลดเอกสารเรียบร้อย');
 await loadDocs();logActivity('upload',f.name,data.id);
});
async function downloadDoc(d){
 const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(d.storage_path,60,{download:d.file_name});
 if(error){toast('ดาวน์โหลดไม่สำเร็จ: '+error.message);return}
 const a=document.createElement('a');a.href=data.signedUrl;a.download=d.file_name;document.body.appendChild(a);a.click();a.remove();
 logActivity('download',d.file_name,d.id);
}
async function deleteDoc(d){
 if(!confirm('ลบเอกสารนี้หรือไม่?'))return;
 const {error:sErr}=await sb.storage.from(BUCKET).remove([d.storage_path]);
 if(sErr){toast('ลบไฟล์ไม่สำเร็จ: '+sErr.message);return}
 const {error}=await sb.from('student_documents').delete().eq('id',d.id);
 if(error){toast('ลบข้อมูลไม่สำเร็จ: '+error.message);return}
 toast('ลบเอกสารแล้ว');await loadDocs();logActivity('delete',d.file_name);
}
let activeFilter='all';
function applyFilters(){
 const q=$('searchFiles').value.toLowerCase();
 document.querySelectorAll('#fileRows tr').forEach(r=>r.style.display=((activeFilter==='all'||r.dataset.type===activeFilter)&&r.textContent.toLowerCase().includes(q))?'':'none');
}
document.querySelectorAll('.tab').forEach(tab=>tab.onclick=()=>{document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));tab.classList.add('active');activeFilter=tab.dataset.filter;applyFilters()});
$('searchFiles').addEventListener('input',applyFilters);

/* ---------- Admin: manage students ---------- */
async function loadStudents(){
 const {data,error}=await sb.from('student_profiles').select('*').order('student_code');
 if(error){toast('โหลดรายชื่อนักศึกษาไม่สำเร็จ: '+error.message);return}
 studentRecords=(data||[]).filter(s=>s.user_id!==me.id);renderStudents();
}
function renderStudents(){
 const body=$('studentRows');body.innerHTML='';
 studentRecords.forEach(s=>{
  const tr=document.createElement('tr');
  [s.student_code,s.full_name,s.department||'-'].forEach(v=>tr.appendChild(el('td',null,v)));
  const status=document.createElement('td');status.appendChild(el('span','file-status',s.status||'กำลังศึกษา'));tr.appendChild(status);
  const actions=document.createElement('td');
  const ed=el('button','mini-action','แก้ไข'),del=el('button','mini-action danger','ลบ');
  ed.onclick=()=>openStudentModal(s);
  del.onclick=async()=>{if(!confirm('ยืนยันลบข้อมูลนักศึกษารายนี้หรือไม่?'))return;const {error}=await sb.from('student_profiles').delete().eq('id',s.id);if(error){toast('ลบไม่สำเร็จ: '+error.message);return}toast('ลบข้อมูลนักศึกษาแล้ว');loadStudents()};
  actions.appendChild(ed);actions.appendChild(document.createTextNode(' '));actions.appendChild(del);tr.appendChild(actions);body.appendChild(tr);
 });
}
function openStudentModal(s){
 editingId=s?s.id:null;
 $('adminModalTitle').textContent=s?'แก้ไขข้อมูลนักศึกษา':'เพิ่มข้อมูลนักศึกษา';
 $('adminStudentCode').value=s?s.student_code:'';$('adminStudentName').value=s?s.full_name:'';$('adminStudentDept').value=s?(s.department||''):'';
 $('adminModal').classList.remove('hidden');
}
$('addStudentBtn').onclick=()=>openStudentModal(null);
$('closeAdminModal').onclick=()=>$('adminModal').classList.add('hidden');
$('saveAdminStudent').onclick=async()=>{
 if(!isAdmin)return;
 const row={student_code:$('adminStudentCode').value.trim(),full_name:$('adminStudentName').value.trim(),department:$('adminStudentDept').value.trim()};
 if(!row.student_code||!row.full_name||!row.department){toast('กรุณากรอกข้อมูลให้ครบ');return}
 row.updated_at=new Date().toISOString();
 const {error}=editingId?await sb.from('student_profiles').update(row).eq('id',editingId):await sb.from('student_profiles').insert(row);
 if(error){toast(/duplicate|unique/i.test(error.message)?'รหัสนักศึกษานี้มีอยู่แล้ว':'บันทึกไม่สำเร็จ: '+error.message);return}
 $('adminModal').classList.add('hidden');toast('บันทึกข้อมูลนักศึกษาแล้ว');loadStudents();
};
