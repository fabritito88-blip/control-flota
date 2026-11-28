(function(){
'use strict';
/*LOGIC*/
const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const MESL=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const pad=n=>String(n).padStart(2,'0');
function todayStr(){const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function monthOf(f){return (f||'').slice(0,7);}
function addMonths(ym,n){const p=ym.split('-').map(Number);const d=new Date(p[0],p[1]-1+n,1);return d.getFullYear()+'-'+pad(d.getMonth()+1);}
function periodTest(p,today){
  const cur=monthOf(today);
  if(p==='mes')return f=>monthOf(f)===cur;
  if(p==='mesPrev'){const pv=addMonths(cur,-1);return f=>monthOf(f)===pv;}
  if(p==='anio')return f=>(f||'').slice(0,4)===cur.slice(0,4);
  return()=>true;
}
const CUR=['BOB','USD'];
const zeroT=()=>({BOB:0,USD:0});
function sumCur(items,pick){const t=zeroT();for(const it of items){for(const pr of pick(it)){const n=Number(pr[0]);const c=pr[1]==='USD'?'USD':'BOB';if(n)t[c]+=n;}}return t;}
const addT=(a,b)=>({BOB:a.BOB+b.BOB,USD:a.USD+b.USD});
const subT=(a,b)=>({BOB:a.BOB-b.BOB,USD:a.USD-b.USD});
/* Un registro de "viajes" es un tramo, como cada línea del cuaderno: sentido A (ida) o DE (vuelta). */
const fletePairs=v=>[[v.flete,v.moneda]];
const cobrarPairs=v=>{if(v.saldo!=null)return v.saldo>0?[[v.saldo,v.moneda]]:[];return (v.flete&&v.cobrado===false)?[[v.flete,v.moneda]]:[];};
const esViaje=v=>v.sentido==='DE'; /* un viaje completo cuenta cuando el camión vuelve */
function diasEntre(a,b){return Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/86400000);}
function ciclos(camionId,tipo,viajes,mants){
  const ev=mants.filter(m=>m.camionId===camionId&&m.tipo===tipo&&m.fecha).sort((a,b)=>a.fecha.localeCompare(b.fecha)||(a.creado||0)-(b.creado||0));
  const vs=viajes.filter(v=>v.camionId===camionId&&v.fecha&&esViaje(v));
  return ev.map((m,i)=>{
    const next=ev[i+1];
    const dentro=vs.filter(v=>v.fecha>=m.fecha&&(!next||v.fecha<next.fecha));
    return {mant:m,viajes:dentro.length,hasta:next?next.fecha:null,vigente:!next};
  });
}
function estadoIntervalo(usados,cada){cada=Number(cada)||0;if(!cada)return 'sin';const r=usados/cada;return r>=1?'bad':(r>=0.8?'warn':'ok');}
function saldoDeuda(d){const ab=(d.abonos||[]).reduce((s,a)=>s+(Number(a.monto)||0),0);return {abonado:ab,saldo:(Number(d.monto)||0)-ab};}
function sueldoMes(condId,base,pagos,periodo){
  const z=()=>({base:0,bonos:0,desc:0,pagado:0,saldo:0});
  const t={BOB:z(),USD:z()};
  if(base&&Number(base.monto))t[base.moneda==='USD'?'USD':'BOB'].base+=Number(base.monto);
  for(const p of pagos){
    if(p.conductorId!==condId||p.periodo!==periodo)continue;
    const c=p.moneda==='USD'?'USD':'BOB',n=Number(p.monto)||0;
    if(p.tipo==='bono')t[c].bonos+=n;else if(p.tipo==='descuento')t[c].desc+=n;else t[c].pagado+=n;
  }
  for(const c of CUR){const x=t[c];x.saldo=x.base+x.bonos-x.desc-x.pagado;}
  return t;
}
/*END LOGIC*/
/* ---------- estado y utilidades ---------- */
const $=(s,el)=>(el||document).querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let nf;try{nf=new Intl.NumberFormat('es-BO',{maximumFractionDigits:2});}catch(e){nf=new Intl.NumberFormat('es',{maximumFractionDigits:2});}
const money=(n,c)=>(c==='USD'?'USD ':'Bs ')+nf.format(n||0);
function fmtFecha(f){return f&&f.length>=10?(+f.slice(8,10))+' '+MES[+f.slice(5,7)-1]+' '+f.slice(0,4):'—';}
const mesLabel=ym=>MESL[+ym.slice(5,7)-1]+' '+ym.slice(0,4);
const S={camiones:[],conductores:[],viajes:[],gastos:[],mant:[],sueldos:[],sueldosBase:[],deudas:[],entregas:[],config:{},
  loaded:{},net:'loading',admin:false,canWrite:null,ui:{tab:'resumen',periodo:'mes',filtro:'todos',detalle:null,mes:monthOf(todayStr()),mesV:monthOf(todayStr()),viajeId:null,verMas:false,q:''}};
let DB=null;
const byId=(a,id)=>a.find(x=>x.id===id);
const camById=id=>byId(S.camiones,id),condById=id=>byId(S.conductores,id);
const byFecha=(a,b)=>(b.fecha||'').localeCompare(a.fecha||'')||(b.creado||0)-(a.creado||0);
const writeOk=()=>S.canWrite!==false;
const dias=n=>n+(n===1?' día':' días');
const CAT_GASTO=[['peaje','Peajes'],['tramites','Trámites'],['reparacion','Reparación'],['viatico','Viáticos por días'],['representacion','Gastos de representación'],['taller','Días de taller o garaje'],['combustible','Combustible'],['balanza','Balanza'],['repuestos','Repuestos'],['lavado','Lavado y engrase'],['impuestos','Seguro, SOAT e impuestos'],['multas','Multas'],['otros','Otros']];
const TIPO_MANT=[['aceite','Cambio de aceite'],['llantas','Cambio de llantas'],['filtros','Filtros'],['frenos','Frenos'],['bateria','Batería'],['mecanica','Mecánica general'],['otro','Otro']];
const TIPO_PAGO=[['sueldo','Pago de sueldo'],['adelanto','Adelanto (pago a cuenta)'],['bono','Bono'],['descuento','Descuento']];
const CONT=[['40',"1×40'"],['20',"1×20'"],['cisterna','Cisterna'],['vacio','Vacío'],['otro','Otro']];
const lab=(list,k)=>{const x=list.find(y=>y[0]===k);return x?x[1]:(k||'—');};
const opts=l=>l.map(x=>({v:x[0],l:x[1]}));
const OPT_MON=[{v:'BOB',l:'Bs'},{v:'USD',l:'USD'}];
function plate(c){if(!c)return '<span class="plate empty">¿?</span>';return c.placa?`<span class="plate">${esc(c.placa)}</span>`:'<span class="plate empty">SIN PLACA</span>';}
const camName=c=>c?esc(c.alias||'Camión'):'Camión eliminado';
function btn(act,label,cls,id,arg){if(!writeOk())return '';return `<button type="button" class="btn ${cls||''}" data-act="${act}"${id?` data-id="${esc(id)}"`:''}${arg!=null?` data-arg="${esc(arg)}"`:''}>${esc(label)}</button>`;}
const rowAttr=(act,id)=>writeOk()?`role="button" tabindex="0" data-act="${act}" data-id="${esc(id)}"`:'';
function fmtT(t,o){
  o=o||{};const p=[];
  for(const c of CUR)if(t[c])p.push(`<span class="amt${o.signed&&t[c]<0?' neg':''}">${money(t[c],c)}</span>`);
  if(!p.length)p.push('<span class="amt zero">Bs 0</span>');
  const tc=Number(S.config.tipoCambio)||0;
  if(tc&&t.USD&&!o.noEq)p.push(`<span class="amt eq">≈ ${money(t.BOB+t.USD*tc,'BOB')}</span>`);
  return `<div class="amts">${p.join('')}</div>`;
}
const head=(title,acts)=>`<div class="sec-h"><h2>${title}</h2><div class="acts">${acts||''}</div></div>`;
function periodChips(){return `<div class="chips" role="group" aria-label="Periodo">${[['mes','Este mes'],['mesPrev','Mes anterior'],['anio','Este año'],['todo','Todo']].map(x=>`<button type="button" class="chip" aria-pressed="${S.ui.periodo===x[0]}" data-act="periodo" data-arg="${x[0]}">${x[1]}</button>`).join('')}</div>`;}
function camChips(){return `<div class="chips" role="group" aria-label="Camión">${[['todos','Todos']].concat(S.camiones.map(c=>[c.id,c.alias||c.placa||'Camión'])).map(x=>`<button type="button" class="chip" aria-pressed="${S.ui.filtro===x[0]}" data-act="filtro" data-arg="${esc(x[0])}">${esc(x[1])}</button>`).join('')}</div>`;}
const emptyBox=(t,p,b)=>`<div class="card empty"><h3>${esc(t)}</h3><p>${esc(p)}</p>${b||''}</div>`;

/* ---------- viáticos, entregas y cuenta de cada chofer ---------- */
const TAR_DEF={bolDia:80,chiDia:20,tallerDia:20,repUsd:50,diasChile:2.5,baseBs:410,baseUsd:100};
const tar=()=>Object.assign({},TAR_DEF,(S.config&&S.config.tarifas)||{});
const CAT_VIAJE=[['peaje','Peajes'],['tramites','Trámites'],['reparacion','Reparación'],['viatico','Viáticos por días'],['representacion','Representación']];
const gDeViaje=id=>S.gastos.filter(g=>g.viajeId===id);
const eDeViaje=id=>S.entregas.filter(e=>e.viajeId===id);
const r2=n=>Math.round(n*100)/100;
function cuenta(condId){
  const r={BOB:{ent:0,gas:0,saldo:0},USD:{ent:0,gas:0,saldo:0}};
  for(const e of S.entregas){if(e.conductorId!==condId)continue;r.BOB.ent+=Number(e.bs)||0;r.USD.ent+=Number(e.usd)||0;}
  for(const g of S.gastos){if(g.conductorId!==condId||!g.deChofer)continue;r[g.moneda==='USD'?'USD':'BOB'].gas+=Number(g.monto)||0;}
  for(const c of CUR)r[c].saldo=r2(r[c].ent-r[c].gas);
  return r;
}
function sugerida(condId){const t=tar(),c=cuenta(condId);return {BOB:Math.max(0,r2(t.baseBs-c.BOB.saldo)),USD:Math.max(0,r2(t.baseUsd-c.USD.saldo))};}
const txtT=t=>[t.BOB?money(t.BOB,'BOB'):'',t.USD?money(t.USD,'USD'):''].filter(Boolean).join(' y ')||'Bs 0';
const textoSaldo=(n,c)=>n===0?'Sin diferencia en '+(c==='USD'?'dólares':'bolivianos'):(n>0?'Le sobra al chofer '+money(n,c)+'. Se descuenta en la próxima entrega.':'La empresa le debe '+money(-n,c)+'. Se suma en la próxima entrega.');
function gcell(v){const g=sumCur(gDeViaje(v.id),gastoPairs);return (g.BOB||g.USD)?fmtT(g,{noEq:1}):'';}

/* ---------- formularios en hoja inferior ---------- */
let sheetCfg=null;
/* Acepta punto o coma. Con miles=true, "1.300" se entiende como 1300 (como se escribe en el cuaderno). */
function parseNum(s,miles){
  s=String(s==null?'':s).replace(/\s/g,'');
  if(s==='')return null;
  if(!/^[0-9.,]+$/.test(s)||!/[0-9]/.test(s))return NaN;
  const ld=s.lastIndexOf('.'),lc=s.lastIndexOf(','),p=Math.max(ld,lc);
  let dec=-1;
  if(ld>=0&&lc>=0)dec=p;
  else if(p>=0){
    const cnt=s.split(s[p]).length-1,after=s.length-p-1;
    if(cnt===1&&!(miles&&after===3))dec=p;
  }
  const ip=(dec>=0?s.slice(0,dec):s).replace(/[.,]/g,''),fp=dec>=0?s.slice(dec+1).replace(/[.,]/g,''):'';
  const n=Number((ip||'0')+(fp?'.'+fp:''));
  return isFinite(n)?n:NaN;
}
function extraHTML(cfg,v){
  const ex=cfg.fields.filter(f=>f.more);
  if(!ex.length)return '';
  const open=ex.some(f=>!f.auto&&v[f.key]!=null&&v[f.key]!==''&&v[f.key]!==false);
  return `<details class="more"${open?' open':''}><summary>Más datos (opcional)</summary><div class="form">${ex.map(f=>fieldHTML(f,v[f.key])).join('')}</div></details>`;
}
function fieldHTML(f,val){
  const id='f_'+f.key,w=f.half?'':' full';
  if(f.type==='heading')return `<h4 class="fh">${esc(f.label)}</h4>`;
  if(f.type==='info')return `<div class="field${w}"><label>${esc(f.label)}</label><div class="info" id="f_${f.key}">${esc(val||'—')}</div></div>`;
  if(f.type==='checkbox')return `<label class="check" for="${id}"><input type="checkbox" id="${id}" name="${f.key}"${val?' checked':''}><span>${esc(f.label)}</span></label>`;
  let inp;
  if(f.type==='select')inp=`<select id="${id}" name="${f.key}">${f.options.map(o=>`<option value="${esc(o.v)}"${String(val==null?'':val)===String(o.v)?' selected':''}>${esc(o.l)}</option>`).join('')}</select>`;
  else if(f.type==='textarea')inp=`<textarea id="${id}" name="${f.key}">${esc(val)}</textarea>`;
  else{
    const num=f.type==='number',ty=num?'text':(f.type||'text'),extra=num?' inputmode="decimal" autocomplete="off"':'';
    inp=`<input id="${id}" name="${f.key}" type="${ty}"${extra}${f.list?` list="${f.list}"`:''} value="${esc(val)}">`;
  }
  return `<div class="field${w}"><label for="${id}">${esc(f.label)}${f.req?' <i>*</i>':''}</label>${inp}${f.hint?`<small>${esc(f.hint)}</small>`:''}</div>`;
}
function openSheet(cfg){
  sheetCfg=cfg;const v=cfg.values||{};
  $('#sheet').innerHTML=`<div class="backdrop" data-close="1"></div><form class="sheet" id="sheetForm" novalidate aria-label="${esc(cfg.title)}"><div class="sheet-h"><h2>${esc(cfg.title)}</h2><button type="button" class="btn sm" data-close="1">Cerrar</button></div>${cfg.note?`<p class="note">${esc(cfg.note)}</p>`:''}<datalist id="lugares"><option value="La Paz"><option value="El Alto"><option value="Oruro"><option value="Cochabamba"><option value="Santa Cruz"><option value="Potosí"><option value="Arica"><option value="Iquique"></datalist><div class="form">${cfg.fields.filter(f=>!f.more).map(f=>fieldHTML(f,v[f.key])).join('')}</div>${extraHTML(cfg,v)}<p class="err" id="sheetErr" role="alert" hidden></p><div class="sheet-f">${cfg.onDelete?'<button type="button" class="btn danger" id="delBtn" data-del="1">Eliminar</button>':'<span></span>'}<button type="submit" class="btn primary" id="saveBtn">${esc(cfg.saveLabel||'Guardar')}</button></div></form>`;
  if(window.matchMedia&&matchMedia('(pointer:fine)').matches){const f=$('#sheetForm input:not([type=checkbox]),#sheetForm select');if(f)f.focus();}
}
function closeSheet(){sheetCfg=null;$('#sheet').innerHTML='';}
function readForm(){
  const out={},bad=[];
  for(const f of sheetCfg.fields){
    if(f.type==='heading'||f.type==='info')continue;
    const el=document.getElementById('f_'+f.key);if(!el)continue;
    if(f.type==='checkbox')out[f.key]=el.checked;
    else if(f.type==='number'){const n=parseNum(el.value,f.miles);if(n!==null&&Number.isNaN(n)){bad.push(f.label);out[f.key]=null;}else out[f.key]=n;}
    else out[f.key]=el.value.trim();
  }
  return {out,bad};
}
function setField(key,val){const el=document.getElementById('f_'+key);if(!el)return;if(el.type==='checkbox')el.checked=!!val;else el.value=val==null?'':val;}
function validate(fields,d,bad){
  if(bad.length)return 'Escribe un número válido en: '+bad.join(', ')+'.';
  for(const f of fields){
    if(f.type==='heading'||f.type==='info')continue;const x=d[f.key];
    if(f.req&&(x===''||x==null))return 'Falta completar: '+f.label+'.';
    if(f.type==='number'&&x!=null&&x<0)return f.label+' no puede ser negativo.';
    if(f.gt0&&!(x>0))return f.label+' debe ser mayor que 0.';
  }
  return '';
}
function errMsg(e){
  const c=e&&e.code;
  if(c==='invalid_argument')return 'No tienes permiso para guardar en esta sección, o el dato no es válido.';
  if(c==='quota_exceeded')return 'Se llenó el espacio de la base de datos. Elimina registros que ya no uses.';
  if(c==='resource_exhausted')return 'Demasiadas operaciones seguidas. Espera un momento y vuelve a intentar.';
  return 'No se pudo guardar. Revisa la conexión e intenta de nuevo.';
}
function showErr(m){const e=$('#sheetErr');if(e){e.textContent=m;e.hidden=!m;}}
async function saveDoc(col,ex,data){
  if(!DB)throw {code:'unavailable'};
  if(ex){const rest=Object.assign({},ex);delete rest.id;await DB.collection(col).doc(ex.id).set(Object.assign(rest,data));}
  else await DB.collection(col).doc().set(Object.assign({},data,{creado:Date.now()}));
}
async function delDoc(col,id){if(!DB)throw {code:'unavailable'};await DB.collection(col).doc(id).delete();}
/* ---------- vistas: resumen y camiones ---------- */
const gastoPairs=g=>[[g.monto,g.moneda]];
function alertas(){
  const out=[],hoy=todayStr();
  for(const c of S.camiones){
    if(c.estado==='inactivo')continue;
    for(const x of [['aceite',c.aceiteCadaViajes,'cambio de aceite'],['llantas',c.llantasCadaViajes,'cambio de llantas']]){
      const cada=Number(x[1]);if(!cada)continue;
      const cs=ciclos(c.id,x[0],S.viajes,S.mant),cur=cs[cs.length-1];
      if(!cur){out.push({n:'warn',c:c,t:'Aún sin '+x[2]+' registrado'});continue;}
      const st=estadoIntervalo(cur.viajes,cada);
      if(st==='warn'||st==='bad')out.push({n:st,c:c,t:cur.viajes+' de '+cada+' viajes desde el último '+x[2]});
    }
    for(const x of [['soatVence','SOAT'],['itvVence','Inspección técnica']]){
      if(!c[x[0]])continue;const d=diasEntre(hoy,c[x[0]]);
      if(d<0)out.push({n:'bad',c:c,t:x[1]+' vencido hace '+dias(-d)});
      else if(d<=30)out.push({n:'warn',c:c,t:x[1]+' vence en '+dias(d)});
    }
  }
  for(const p of S.conductores){
    if(p.estado==='inactivo'||!p.licenciaVence)continue;const d=diasEntre(hoy,p.licenciaVence);
    if(d<0)out.push({n:'bad',t:'Licencia de '+p.nombre+' vencida hace '+dias(-d)});
    else if(d<=30)out.push({n:'warn',t:'Licencia de '+p.nombre+' vence en '+dias(d)});
  }
  return out.sort((a,b)=>(a.n==='bad'?0:1)-(b.n==='bad'?0:1));
}
function clientesDeben(){
  const m={};
  for(const v of S.viajes){if(!cobrarPairs(v).length)continue;const k=(v.cliente||'Sin cliente').trim().toUpperCase();(m[k]=m[k]||[]).push(v);}
  const w=Number(S.config.tipoCambio)||7;
  const l=Object.keys(m).map(k=>[k,sumCur(m[k],cobrarPairs),m[k].length]).sort((a,b)=>(b[1].BOB+b[1].USD*w)-(a[1].BOB+a[1].USD*w));
  if(!l.length)return '';
  return `<div class="card flush" style="margin-top:14px"><h3>Clientes con saldo pendiente</h3>${l.slice(0,12).map(x=>`<div class="row two"><div class="main"><div class="t">${esc(x[0])}</div><div class="s">${x[2]} ${x[2]===1?'tramo':'tramos'}</div></div><div class="right">${fmtT(x[1],{noEq:1})}</div></div>`).join('')}</div>`;
}
function tile(act,label,sub,cls,arg){return `<button type="button" class="tile ${cls||''}" data-act="${act}"${arg!=null?` data-arg="${esc(arg)}"`:''}><b>${esc(label)}</b><span>${esc(sub||'')}</span></button>`;}
function vResumen(){
  if(!S.camiones.length)return emptyBox('Empieza por tus camiones','Agrega cada camión y su chofer. Después podrás anotar viajes, gastos y mantenimiento.',btn('nuevoCamion','Agregar camión','primary'));
  const inP=periodTest(S.ui.periodo,todayStr());
  const vs=S.viajes.filter(v=>inP(v.fecha)),gs=S.gastos.filter(g=>inP(g.fecha)),ms=S.mant.filter(m=>inP(m.fecha));
  const ing=sumCur(vs,fletePairs),gas=addT(sumCur(gs,gastoPairs),sumCur(ms,gastoPairs)),res=subT(ing,gas);
  const cobrar=sumCur(S.viajes,cobrarPairs),nViajes=vs.filter(esViaje).length;
  let extra='';
  if(S.admin){
    const sp=sumCur(S.sueldos.filter(p=>inP(p.fecha)&&(p.tipo==='sueldo'||p.tipo==='adelanto')),gastoPairs);
    extra=`<div class="card"><div class="lbl">Sueldos y adelantos pagados</div><div class="val">${fmtT(sp)}</div></div><div class="card"><div class="lbl">Queda después de sueldos</div><div class="val">${fmtT(subT(res,sp),{signed:1})}</div></div>`;
  }
  const al=alertas();
  const acciones=writeOk()?`<div class="tiles big">${tile('nuevoViaje','Anotar un viaje','Con su dinero entregado y sus gastos','primary')}${tile('tab','Gastos de un viaje','Revisar o corregir lo entregado y gastado','','gviaje')}</div>`:'';
  const avisos=al.length?`<div class="card flush" style="margin-bottom:14px"><h3>Atención</h3>${al.map(a=>`<div class="alert"><span class="pill ${a.n}">${a.n==='bad'?'Urgente':'Pronto'}</span><span>${a.c?`<b>${camName(a.c)}</b> · `:''}${esc(a.t)}</span></div>`).join('')}</div>`:'';
  const menu=`<div class="tiles">${tile('tab','Cuaderno de viajes','Tabla de todos los viajes','','viajes')}${tile('tab','Cuenta de choferes','Entregas, viáticos y ajustes','','cuentas')}${tile('tab','Todos los gastos','Combustible, repuestos y más','','gastos')}${tile('tab','Aceite y llantas','Cuántos viajes lleva cada cambio','','mant')}${tile('tab','Camiones y choferes','Datos de cada camión','','camiones')}${S.admin?tile('tab','Sueldos','Pagos y adelantos','','sueldos')+tile('tab','Deudas','Lo que debemos y lo que nos deben','','deudas'):''}</div>`;
  const filas=S.camiones.filter(c=>c.estado!=='inactivo').map(c=>{
    const v2=vs.filter(v=>v.camionId===c.id),i2=sumCur(v2,fletePairs),p=condById(c.conductorId);
    const g2=addT(sumCur(gs.filter(g=>g.camionId===c.id),gastoPairs),sumCur(ms.filter(m=>m.camionId===c.id),gastoPairs));
    return `<div class="card truck" role="button" tabindex="0" data-act="verCamion" data-id="${esc(c.id)}"><div class="truck-h">${plate(c)}<h3>${camName(c)}</h3></div><div class="s">${p?'Chofer: '+esc(p.nombre)+' · ':''}${v2.filter(esViaje).length} viajes completos</div><div style="margin-top:8px"><div class="kv"><span>Fletes</span>${fmtT(i2,{noEq:1})}</div><div class="kv"><span>Gastos</span>${fmtT(g2,{noEq:1})}</div><div class="kv"><b>Queda</b>${fmtT(subT(i2,g2),{signed:1,noEq:1})}</div></div>${miniCiclo(c,'aceite')}${miniCiclo(c,'llantas')}</div>`;
  }).join('');
  return acciones+avisos+menu
   +`<h2 style="margin:22px 0 10px">Resumen</h2>`+periodChips()
   +`<div class="kpis"><div class="card"><div class="lbl">Viajes completos</div><div class="val">${nViajes}</div><div class="s">${vs.length} tramos</div></div><div class="card"><div class="lbl">Fletes</div><div class="val">${fmtT(ing)}</div></div><div class="card"><div class="lbl">Gastos (con mantenimiento)</div><div class="val">${fmtT(gas)}</div></div><div class="card"><div class="lbl">Queda</div><div class="val">${fmtT(res,{signed:1})}</div></div>${extra}<div class="card"><div class="lbl">Clientes nos deben</div><div class="val">${fmtT(cobrar)}</div></div></div>`
   +clientesDeben()
   +`<h3 style="margin:18px 0 10px">Por camión</h3><div class="grid">${filas}</div>`
   +`<p class="s" style="margin-top:14px">${Number(S.config.tipoCambio)?'Tipo de cambio usado para los equivalentes: Bs '+nf.format(S.config.tipoCambio)+' por USD. ':'Los montos en Bs y USD se muestran por separado. '}${writeOk()?'<button type="button" class="btn sm" data-act="tc">Definir tipo de cambio</button>':''}</p>`;
}
function miniCiclo(c,tipo){
  const cs=ciclos(c.id,tipo,S.viajes,S.mant),nom=tipo==='aceite'?'Aceite':'Llantas del tracto';
  const cada=Number(tipo==='aceite'?c.aceiteCadaViajes:c.llantasCadaViajes)||0;
  if(!cs.length)return `<div class="mini"><div class="mini-h"><span>${nom}</span><span class="muted">Sin cambio registrado</span></div></div>`;
  const cur=cs[cs.length-1],st=estadoIntervalo(cur.viajes,cada);
  return `<div class="mini"><div class="mini-h"><span>${nom}</span><span><b>${cur.viajes}</b>${cada?' de '+cada:''} ${cur.viajes===1?'viaje':'viajes'} desde el ${fmtFecha(cur.mant.fecha)}</span></div>${cada?`<div class="bar"><i class="${st}" style="width:${Math.min(100,Math.round(cur.viajes/cada*100))}%"></i></div>`:''}</div>`;
}
function vCamiones(){
  if(S.ui.detalle){const c=camById(S.ui.detalle);if(c)return vDetalle(c);S.ui.detalle=null;}
  const cards=S.camiones.slice().sort((a,b)=>(a.estado==='inactivo')-(b.estado==='inactivo')).map(c=>{
    const p=condById(c.conductorId);
    return `<div class="card truck" role="button" tabindex="0" data-act="verCamion" data-id="${esc(c.id)}"><div class="truck-h">${plate(c)}<h3>${camName(c)}</h3><span class="pill">${c.tipo==='cisterna'?'Cisterna':'Carga'}</span>${c.tambienCarga?'<span class="pill">También carga</span>':''}${c.estado==='inactivo'?'<span class="pill warn">Inactivo</span>':''}</div><div class="s">${p?'Conductor: '+esc(p.nombre):'Sin conductor asignado'}</div>${miniCiclo(c,'aceite')}${miniCiclo(c,'llantas')}</div>`;
  }).join('');
  const cond=S.conductores.map(p=>{const c=S.camiones.find(x=>x.conductorId===p.id);
    return `<div class="row two" ${rowAttr('editConductor',p.id)}><div class="main"><div class="t">${esc(p.nombre)}${p.estado==='inactivo'?' <span class="pill warn">Inactivo</span>':''}</div><div class="s">${c?'Maneja '+camName(c)+(c.placa?' · '+esc(c.placa):''):'Sin camión asignado'}${p.telefono?' · '+esc(p.telefono):''}</div></div><div class="right">${p.licenciaVence?'Licencia hasta<br>'+fmtFecha(p.licenciaVence):''}</div></div>`;}).join('');
  return head('Camiones',btn('nuevoCamion','Agregar camión','primary'))
   +(cards?`<div class="grid">${cards}</div>`:emptyBox('Sin camiones','Agrega el primero para empezar a registrar viajes.'))
   +'<div style="height:22px"></div>'+head('Conductores',btn('nuevoConductor','Agregar conductor'))
   +(cond?`<div class="card flush">${cond}</div>`:emptyBox('Sin conductores','Registra a cada conductor con su teléfono y la fecha de vencimiento de su licencia.'));
}
function filaCiclo(ci,cada){
  const m=ci.mant,d=diasEntre(m.fecha,ci.hasta||todayStr()),st=ci.vigente?estadoIntervalo(ci.viajes,cada):'sin';
  return `<div class="row two" ${rowAttr('editMant',m.id)}><div class="main"><div class="t">${fmtFecha(m.fecha)}${ci.vigente?' <span class="pill">En uso</span>':''}</div><div class="s">${m.monto?money(m.monto,m.moneda):'Sin costo cargado'}${m.cantidad?' · ×'+esc(m.cantidad):''}${m.detalle?' · '+esc(m.detalle):''}</div>${ci.vigente&&cada?`<div class="bar" aria-hidden="true"><i class="${st}" style="width:${Math.min(100,Math.round(ci.viajes/cada*100))}%"></i></div>`:''}</div><div class="right"><div class="big">${ci.viajes}</div><div>${ci.viajes===1?'viaje':'viajes'}${ci.vigente&&cada?' de '+cada:''}</div><div class="muted">${dias(d)}</div></div></div>`;
}
function bloqueCiclos(c,tipo,titulo){
  const cs=ciclos(c.id,tipo,S.viajes,S.mant),cada=Number(tipo==='aceite'?c.aceiteCadaViajes:c.llantasCadaViajes)||0;
  const hechos=cs.filter(x=>!x.vigente),prom=hechos.length?Math.round(hechos.reduce((s,x)=>s+x.viajes,0)/hechos.length*10)/10:null;
  return `<div class="card flush"><h3>${titulo}</h3>${prom!=null?`<div class="s" style="padding:0 14px 8px">Cada cambio completo duró en promedio ${nf.format(prom)} viajes.</div>`:''}${cs.length?cs.slice().reverse().map(x=>filaCiclo(x,cada)).join(''):'<div class="s" style="padding:0 14px 14px">Aún no hay cambios. Al registrar el primero, aquí verás cuántos viajes dura cada uno.</div>'}<div style="padding:10px 14px">${btn('nuevoMant','Anotar '+(tipo==='aceite'?'cambio de aceite':'cambio de llantas'),'sm',c.id,tipo)}</div></div>`;
}
function vDetalle(c){
  const inP=periodTest(S.ui.periodo,todayStr()),p=condById(c.conductorId);
  const vs=S.viajes.filter(v=>v.camionId===c.id&&inP(v.fecha)).sort(byFecha),gs=S.gastos.filter(g=>g.camionId===c.id&&inP(g.fecha)),ms=S.mant.filter(m=>m.camionId===c.id&&inP(m.fecha));
  const ing=sumCur(vs,fletePairs),gas=addT(sumCur(gs,gastoPairs),sumCur(ms,gastoPairs));
  const cats=CAT_GASTO.map(k=>[k[1],sumCur(gs.filter(g=>g.categoria===k[0]),gastoPairs)]).filter(x=>x[1].BOB||x[1].USD);
  const otros=S.mant.filter(m=>m.camionId===c.id&&m.tipo!=='aceite'&&m.tipo!=='llantas').sort(byFecha).slice(0,8);
  return `<p style="margin:0 0 10px"><button type="button" class="btn sm" data-act="volver">← Camiones</button></p>`
   +`<div class="sec-h"><div><div class="truck-h">${plate(c)}<h2>${camName(c)}</h2></div><div class="s">${c.tipo==='cisterna'?'Cisterna':'Carga'}${c.tambienCarga?' · también carga':''}${c.marca||c.modelo?' · '+esc([c.marca,c.modelo,c.anio].filter(Boolean).join(' ')):''}${c.capacidad?' · '+esc(c.capacidad):''}<br>${p?'Conductor: '+esc(p.nombre)+(p.telefono?' · '+esc(p.telefono):''):'Sin conductor asignado'}${c.soatVence?' · SOAT hasta '+fmtFecha(c.soatVence):''}${c.itvVence?' · Inspección hasta '+fmtFecha(c.itvVence):''}</div></div><div class="acts">${btn('editCamion','Editar','',c.id)}${btn('nuevoViaje','+ Viaje','primary',c.id)}${btn('nuevoGasto','+ Gasto','',c.id)}${btn('nuevoMant','+ Mantenimiento','',c.id)}</div></div>`
   +periodChips()+`<div class="kpis" style="margin-bottom:14px"><div class="card"><div class="lbl">Ingresos</div><div class="val">${fmtT(ing)}</div></div><div class="card"><div class="lbl">Gastos y mantenimiento</div><div class="val">${fmtT(gas)}</div></div><div class="card"><div class="lbl">Resultado</div><div class="val">${fmtT(subT(ing,gas),{signed:1})}</div></div></div>`
   +`<div class="stack">${bloqueCiclos(c,'aceite','Aceite: viajes por cambio')}${bloqueCiclos(c,'llantas','Llantas: viajes por cambio')}`
   +(cats.length?`<div class="card"><h3>Gastos por categoría</h3>${cats.map(x=>`<div class="kv"><span>${esc(x[0])}</span><span>${fmtT(x[1],{noEq:1})}</span></div>`).join('')}</div>`:'')
   +(otros.length?`<div class="card flush"><h3>Otros mantenimientos</h3>${otros.map(rowMant).join('')}</div>`:'')
   +`<div class="card flush"><h3>Tramos del periodo</h3>${vs.length?vs.slice(0,15).map(rowViaje).join(''):'<div class="s" style="padding:0 14px 14px">Sin tramos en este periodo.</div>'}</div></div>`;
}
/* ---------- vistas: viajes, gastos, mantenimiento, sueldos, deudas ---------- */
function rowViaje(v){
  const c=camById(v.camionId),f=v.fecha||'';
  const det=[lab(CONT,v.contenedor),v.mercaderia,v.cliente?'('+v.cliente+')':'',v.consignatario?'Consignatario: '+v.consignatario:'',v.pesoTm?nf.format(v.pesoTm)+' Tm':'',v.devolucion?'Devolución: '+v.devolucion:''].filter(Boolean).map(esc).join(' · ');
  const deb=v.saldo>0?`<div><span class="st warn">debe ${money(v.saldo,v.moneda)}</span></div>`:(v.cobrado===true?'<div><span class="st good">cobrado</span></div>':(v.cobrado===false&&v.saldo==null&&v.flete?'<div><span class="st warn">por cobrar</span></div>':''));
  const fl=(v.flete?`<div>${money(v.flete,v.moneda)}</div>`:'<div class="muted">Sin flete</div>')+deb;
  return `<div class="row" ${rowAttr('editViaje',v.id)}><div class="dt"><b>${f?+f.slice(8,10):'–'}</b><span>${f?MES[+f.slice(5,7)-1]:''}</span></div><div class="main"><div class="t">${v.sentido==='DE'?'De':'A'} ${esc(v.lugar||'—')}</div><div class="s">${plate(c)} ${det}</div></div><div class="right">${fl}</div></div>`;
}
const fcorta=f=>f&&f.length>=10?(+f.slice(8,10))+'-'+(+f.slice(5,7))+'-'+f.slice(2,4):'—';
/* ---------- cuaderno de viajes: buscador y consignatario ---------- */
const norm=s=>String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
function hayViaje(v,gi){
  const c=camById(v.camionId),p=condById(v.conductorId),f=v.fecha||'',mm=f?+f.slice(5,7)-1:-1,dd=f?+f.slice(8,10):0;
  const partes=[f,fcorta(f),f?f.slice(8,10)+'/'+f.slice(5,7)+'/'+f.slice(0,4):'',f?dd+' '+MES[mm]+' '+MESL[mm]+' '+f.slice(0,4):'',
    v.sentido==='DE'?'vuelta de':'ida a',v.lugar,v.origen,v.cargaEn,c?c.alias:'',c?c.placa:'',c&&c.placa?String(c.placa).replace(/[-\s]/g,''):'',p?p.nombre:'',
    v.contenedor==='otro'?'':lab(CONT,v.contenedor),v.mercaderia,v.cliente,v.consignatario,v.pesoTm?v.pesoTm+' tm '+nf.format(v.pesoTm):'',
    v.flete?v.flete+' '+nf.format(v.flete)+(v.moneda==='USD'?' usd dolares':' bs bolivianos'):'',v.saldo>0?'debe '+v.saldo+' '+nf.format(v.saldo):'',
    v.factura,v.devolucion,v.notas,v.cobrado===true?'cobrado':'',
    (gi[v.id]||[]).map(g=>lab(CAT_GASTO,g.categoria)+' '+(g.descripcion||'')).join(' ')];
  return norm(partes.filter(x=>x!==''&&x!=null).join(' | '));
}
function cuerpoViajes(){
  const f=S.ui.filtro,toks=norm((S.ui.q||'').trim()).split(/\s+/).filter(Boolean),busca=toks.length>0;
  const m=S.ui.mesV,todo=m==='todo'||busca,inM=x=>todo||monthOf(x)===m,delCam=x=>f==='todos'||x.camionId===f;
  const gi={};S.gastos.forEach(g=>{if(g.viajeId)(gi[g.viajeId]=gi[g.viajeId]||[]).push(g);});
  let l=S.viajes.filter(v=>inM(v.fecha)&&delCam(v));
  if(busca)l=l.filter(v=>{const h=hayViaje(v,gi);return toks.every(t=>h.indexOf(t)>=0);});
  l.sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||'')||(a.creado||0)-(b.creado||0));
  const ing=sumCur(l,fletePairs),deben=sumCur(l,cobrarPairs),ids=new Set(l.map(v=>v.id)),gv=sumCur(S.gastos.filter(g=>g.viajeId&&ids.has(g.viajeId)),gastoPairs);
  const c=f!=='todos'?camById(f):null,p=c?condById(c.conductorId):null;
  const peso=l.reduce((s,v)=>s+(Number(v.pesoTm)||0),0),ed=writeOk();
  const filas=l.map(v=>{
    const cm=camById(v.camionId),cont=v.contenedor==='otro'?'':lab(CONT,v.contenedor);
    return `<tr><td>${fcorta(v.fecha)}</td><td class="det"><b>${v.sentido==='DE'?'De':'A'}</b> ${esc(v.lugar||'')}${(v.origen||v.cargaEn)?'<div class="s">'+esc([v.origen?'Sale de '+v.origen:'',v.cargaEn?'carga en '+v.cargaEn:''].filter(Boolean).join(' · '))+'</div>':''}</td><td>${plate(cm)}</td><td class="det">${esc([cont,v.mercaderia].filter(Boolean).join(' '))}${v.cliente?' <b>('+esc(v.cliente)+')</b>':''}${v.notas?'<div class="s">'+esc(v.notas)+'</div>':''}</td><td class="det">${esc(v.consignatario||'')}</td><td class="num">${v.pesoTm?nf.format(v.pesoTm)+' Tm':''}</td><td class="num">${v.flete?money(v.flete,v.moneda):''}</td><td class="num">${v.saldo>0?'<span class="st warn">'+money(v.saldo,v.moneda)+'</span>':''}</td><td class="num">${gcell(v)}</td><td>${esc(v.factura||'')}</td><td class="det">${esc(v.devolucion||'')}</td><td><div class="acts"><button type="button" class="btn sm primary" data-act="abrirHoja" data-id="${esc(v.id)}">Gastos</button>${ed?btn('editViaje','Cambiar','sm',v.id):''}</div></td></tr>`;
  }).join('');
  const tabla=l.length?`<p class="s swipe">Desliza la tabla hacia el costado para ver todas las columnas.</p><div class="tw"><table class="cu"><thead><tr><th>Fecha</th><th>Destino</th><th>Placa</th><th>Detalle</th><th>Consignatario</th><th class="num">Peso</th><th class="num">Flete</th><th class="num">Debe</th><th class="num">Gastos</th><th>Fact.</th><th>Devolución</th><th></th></tr></thead><tbody>${filas}</tbody><tfoot><tr><td colspan="5">Total: ${l.filter(esViaje).length} viajes completos (${l.length} tramos)</td><td class="num">${peso?nf.format(peso)+' Tm':''}</td><td class="num">${fmtT(ing,{noEq:1})}</td><td class="num">${fmtT(deben,{noEq:1})}</td><td class="num">${fmtT(gv,{noEq:1})}</td><td colspan="3"></td></tr></tfoot></table></div><p class="s" style="margin-top:10px">Cada línea es un tramo, como en el cuaderno. "Debe" es lo que el cliente aún no pagó (Total dif).</p>`
   :(busca?emptyBox('No se encontró nada','Prueba con otra palabra'+(c?', o toca "Todos" arriba: ahora solo se busca en un camión.':'.'))
          :emptyBox('No hay viajes anotados aquí','Cambia de mes con las flechas, toca "Ver todo" o anota un viaje nuevo.',btn('nuevoViaje','Anotar viaje','primary',c?c.id:'')));
  if(busca)return `<p class="note" style="font-size:16px">Buscando en todo el registro${c?' (solo '+camName(c)+')':''}: <b>${l.length} ${l.length===1?'tramo':'tramos'}</b></p>`+tabla;
  const gs=S.gastos.filter(g=>inM(g.fecha)&&delCam(g)),ms=S.mant.filter(x=>inM(x.fecha)&&delCam(x));
  const gas=addT(sumCur(gs,gastoPairs),sumCur(ms,gastoPairs));
  const nav=`<div class="monthnav">${todo?'':'<button type="button" class="btn sm" data-act="mesV" data-arg="-1" aria-label="Mes anterior">‹</button>'}<span>${todo?'Todo el registro':mesLabel(m)}</span>${todo?'':'<button type="button" class="btn sm" data-act="mesV" data-arg="1" aria-label="Mes siguiente">›</button>'}<button type="button" class="chip" data-act="mesTodo">${todo?'Volver al mes':'Ver todo'}</button></div>`;
  const camCard=c?`<div class="card" style="margin-bottom:14px"><div class="truck-h">${plate(c)}<h3>${camName(c)}</h3></div><div class="s">${p?'Chofer: '+esc(p.nombre):'Sin chofer asignado'}</div>${miniCiclo(c,'aceite')}${miniCiclo(c,'llantas')}</div>`:'';
  const kp=`<div class="kpis" style="margin-bottom:14px"><div class="card"><div class="lbl">Viajes completos</div><div class="val">${l.filter(esViaje).length}</div></div><div class="card"><div class="lbl">Fletes</div><div class="val">${fmtT(ing)}</div></div><div class="card"><div class="lbl">Gastos (con mantenimiento)</div><div class="val">${fmtT(gas)}</div></div><div class="card"><div class="lbl">Queda</div><div class="val">${fmtT(subT(ing,gas),{signed:1})}</div></div><div class="card"><div class="lbl">Nos deben</div><div class="val">${fmtT(deben)}</div></div></div>`;
  return nav+camCard+tabla+'<h3 style="margin:20px 0 10px">Resumen</h3>'+kp;
}
function vViajes(){
  const f=S.ui.filtro,c=f!=='todos'?camById(f):null,q=S.ui.q||'';
  const barra=`<div class="searchbar"><input id="q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Buscar cliente, placa, fecha…" aria-label="Buscar en el cuaderno" value="${esc(q)}"><button type="button" class="btn" id="qclear" data-act="limpiarQ"${q?'':' hidden'}>Borrar</button></div>`;
  return head('Cuaderno de viajes',btn('nuevoViaje','Anotar viaje','primary',c?c.id:''))+camChips()+barra+`<div id="vcuerpo">${cuerpoViajes()}</div>`;
}
function rowGasto(g){
  const c=camById(g.camionId),f=g.fecha||'';
  return `<div class="row" ${rowAttr('editGasto',g.id)}><div class="dt"><b>${f?+f.slice(8,10):'–'}</b><span>${f?MES[+f.slice(5,7)-1]:''}</span></div><div class="main"><div class="t">${esc(lab(CAT_GASTO,g.categoria))}</div><div class="s">${plate(c)} ${esc(g.descripcion||(g.dias?nf.format(g.dias)+' días':''))}</div></div><div class="right">${money(g.monto,g.moneda)}</div></div>`;
}
function vGastos(){
  const inP=periodTest(S.ui.periodo,todayStr()),f=S.ui.filtro;
  const l=S.gastos.filter(g=>inP(g.fecha)&&(f==='todos'||g.camionId===f)).sort(byFecha);
  return head('Gastos',btn('nuevoGasto','Anotar gasto','primary',f!=='todos'?f:''))+periodChips()+camChips()
   +(l.length?`<div class="sum"><span>Total:</span>${fmtT(sumCur(l,gastoPairs),{noEq:1})}</div><div class="card flush">${l.map(rowGasto).join('')}</div>`
   :emptyBox('Sin gastos en este periodo','Registra combustible, peajes, balanza, viáticos y reparaciones de cada camión.',btn('nuevoGasto','Anotar gasto','primary')))
   +'<p class="s" style="margin-top:12px">Los cambios de aceite y llantas se cargan en Mantenimiento, con su costo. No los repitas aquí.</p>';
}
function rowMant(m){
  const c=camById(m.camionId),f=m.fecha||'';
  let ci=null;if(m.tipo==='aceite'||m.tipo==='llantas')ci=ciclos(m.camionId,m.tipo,S.viajes,S.mant).find(x=>x.mant.id===m.id);
  return `<div class="row" ${rowAttr('editMant',m.id)}><div class="dt"><b>${f?+f.slice(8,10):'–'}</b><span>${f?MES[+f.slice(5,7)-1]:''}</span></div><div class="main"><div class="t">${esc(lab(TIPO_MANT,m.tipo))}</div><div class="s">${plate(c)} ${esc([m.detalle,m.proveedor].filter(Boolean).join(' · '))}</div></div><div class="right">${m.monto?money(m.monto,m.moneda):''}${ci?`<div class="muted">${ci.viajes} ${ci.viajes===1?'viaje':'viajes'}${ci.vigente?' (en uso)':''}</div>`:''}</div></div>`;
}
function vMant(){
  const f=S.ui.filtro,l=S.mant.filter(m=>f==='todos'||m.camionId===f).sort(byFecha);
  const cards=S.camiones.filter(c=>c.estado!=='inactivo').map(c=>`<div class="card"><div class="truck-h">${plate(c)}<h3>${camName(c)}</h3></div>${miniCiclo(c,'aceite')}${miniCiclo(c,'llantas')}<div class="acts" style="margin-top:12px">${btn('nuevoMant','Cambié el aceite','sm primary',c.id,'aceite')}${btn('nuevoMant','Cambié llantas','sm',c.id,'llantas')}</div></div>`).join('');
  return head('Aceite, llantas y mantenimiento',btn('nuevoMant','Anotar mantenimiento','primary',f!=='todos'?f:''))
   +(cards?`<div class="grid" style="margin-bottom:18px">${cards}</div>`:'')
   +'<h3 style="margin:6px 0 10px">Historial</h3>'+camChips()
   +(l.length?`<div class="card flush">${l.map(rowMant).join('')}</div>`:emptyBox('Sin mantenimientos','Anota cada cambio de aceite o de llantas. La app cuenta cuántos viajes dura cada uno.',btn('nuevoMant','Anotar mantenimiento','primary')));
}
function rowElegir(v){
  const c=camById(v.camionId),p=condById(v.conductorId),g=sumCur(gDeViaje(v.id),gastoPairs);
  const ruta=[v.origen?'sale de '+v.origen:'',v.cargaEn?'carga en '+v.cargaEn:''].filter(Boolean).join(' · ');
  return `<div class="row two" role="button" tabindex="0" data-act="abrirHoja" data-id="${esc(v.id)}"><div class="main"><div class="t">${fcorta(v.fecha)} · <b>${v.sentido==='DE'?'De':'A'}</b> ${esc(v.lugar||'')} ${plate(c)}</div><div class="s">${esc([v.mercaderia,v.cliente?'('+v.cliente+')':'',p?p.nombre:'',ruta].filter(Boolean).join(' · '))}</div></div><div class="right">${(g.BOB||g.USD)?fmtT(g,{noEq:1}):'<span class="muted">Sin gastos</span>'}</div></div>`;
}
function vGViaje(){
  const vj=S.ui.viajeId?byId(S.viajes,S.ui.viajeId):null;
  if(vj)return vHoja(vj);
  const f=S.ui.filtro,todos=S.viajes.filter(v=>f==='todos'||v.camionId===f).sort(byFecha),l=todos.slice(0,S.ui.verMas?300:12);
  return head('Gastos de un viaje')+'<p class="note" style="font-size:16px">Toca un viaje para ver o corregir su dinero entregado y sus gastos. Al anotar un viaje nuevo, esto ya se registra ahí mismo.</p>'+camChips()
   +(l.length?`<div class="card flush">${l.map(rowElegir).join('')}</div>`+((todos.length>l.length)?'<p style="margin-top:12px"><button type="button" class="btn" data-act="verMas">Ver más viajes</button></p>':''):emptyBox('Aún no hay viajes','Primero anota un viaje.',btn('nuevoViaje','Anotar viaje','primary')));
}
function vHoja(vj){
  const c=camById(vj.camionId),p=condById(vj.conductorId),ed=writeOk();
  const gs=gDeViaje(vj.id).sort(byFecha),es=eDeViaje(vj.id).sort(byFecha);
  const tg=sumCur(gs,gastoPairs),te=zeroT();
  for(const e of es){te.BOB+=Number(e.bs)||0;te.USD+=Number(e.usd)||0;}
  const dif=subT(te,tg),sg=p?sugerida(p.id):null,ct=p?cuenta(p.id):null;
  const rg=gs.map(g=>`<div class="row two" ${rowAttr('editGasto',g.id)}><div class="main"><div class="t">${esc(lab(CAT_GASTO,g.categoria))}</div><div class="s">${fcorta(g.fecha)}${g.dias?' · '+nf.format(g.dias)+' días'+(g.categoria==='viatico'?(g.lado==='chile'?', lado chileno':', lado boliviano'):''):''}${g.descripcion?' · '+esc(g.descripcion):''}</div></div><div class="right">${money(g.monto,g.moneda)}</div></div>`).join('');
  const re=es.map(e=>`<div class="row two" ${rowAttr('editEntrega',e.id)}><div class="main"><div class="t">Entregado el ${fcorta(e.fecha)}</div><div class="s">${esc(e.nota||'')}</div></div><div class="right">${e.bs?'<div>'+money(e.bs,'BOB')+'</div>':''}${e.usd?'<div>'+money(e.usd,'USD')+'</div>':''}</div></div>`).join('');
  const ruta=[vj.origen?'Sale de '+vj.origen:'',vj.cargaEn?'carga en '+vj.cargaEn:'',(vj.sentido==='DE'?'viene de ':'va a ')+(vj.lugar||'')].filter(Boolean).join(' · ');
  return '<p style="margin:0 0 12px"><button type="button" class="btn sm" data-act="otroViaje">← Elegir otro viaje</button></p>'
   +`<div class="card" style="margin-bottom:14px"><div class="truck-h">${plate(c)}<h3>${camName(c)}</h3></div><div class="t">${fcorta(vj.fecha)} · ${esc(ruta)}</div><div class="s">${esc([lab(CONT,vj.contenedor),vj.mercaderia,vj.cliente?'('+vj.cliente+')':''].filter(Boolean).join(' '))}</div><div class="s">${p?'Chofer: '+esc(p.nombre):'Este viaje no tiene chofer. Elígelo en "Cambiar viaje y gastos".'}</div>${ed?'<div class="acts" style="margin-top:10px">'+btn('editViaje','Cambiar viaje y gastos','sm',vj.id)+'</div>':''}</div>`
   +`<div class="card flush" style="margin-bottom:14px"><h3>Dinero entregado al chofer</h3>${re||'<div class="s" style="padding:0 14px 8px">Todavía no se anotó ninguna entrega.</div>'}${ed?`<div style="padding:10px 14px">${(sg&&!es.length)?'<div class="s" style="margin-bottom:8px">Sugerido: <b>'+esc(txtT(sg))+'</b> (entrega normal más lo que quedó del viaje anterior)</div>':''}${btn('nuevaEntrega','Anotar entrega','sm primary',vj.conductorId||'',vj.id)}</div>`:''}</div>`
   +`<div class="card flush" style="margin-bottom:14px"><h3>Gastos del viaje</h3>${ed?'<div class="acts" style="padding:0 14px 10px">'+CAT_VIAJE.map(k=>btn('nuevoGastoV','+ '+k[1],'sm',vj.id,k[0])).join('')+'</div>':''}${rg||'<div class="s" style="padding:0 14px 14px">Todavía no se anotó ningún gasto.</div>'}</div>`
   +`<div class="card" style="margin-bottom:14px"><h3>Resumen del viaje</h3><div class="kv"><span>Entregado</span>${fmtT(te,{noEq:1})}</div><div class="kv"><span>Gastado</span>${fmtT(tg,{noEq:1})}</div><div class="kv"><b>Sobra (+) o falta (−)</b>${fmtT(dif,{signed:1,noEq:1})}</div><p class="s" style="margin:8px 0 0">Si falta, se suma a la próxima entrega. Si sobra, se descuenta.</p></div>`
   +(p&&ct?`<div class="card"><h3>Cuenta de ${esc(p.nombre)} (todos los viajes)</h3>${CUR.filter(k=>ct[k].ent||ct[k].gas).map(k=>`<p class="s" style="margin:4px 0">${esc(textoSaldo(ct[k].saldo,k))}</p>`).join('')||'<p class="s">Aún sin movimientos.</p>'}<p style="margin:10px 0 0"><b>Para el próximo viaje entregar: ${esc(txtT(sg))}</b></p><div class="acts" style="margin-top:10px"><button type="button" class="btn sm" data-act="tab" data-arg="cuentas">Ver cuenta de choferes</button></div></div>`:'');
}
function vCuentas(){
  const act=S.conductores.filter(p=>p.estado!=='inactivo');
  const cards=act.map(p=>{
    const ct=cuenta(p.id),sg=sugerida(p.id),cam=S.camiones.find(x=>x.conductorId===p.id);
    const tE={BOB:ct.BOB.ent,USD:ct.USD.ent},tG={BOB:ct.BOB.gas,USD:ct.USD.gas},tS={BOB:ct.BOB.saldo,USD:ct.USD.saldo};
    const mov=S.entregas.filter(e=>e.conductorId===p.id).map(e=>({t:'e',f:e.fecha,id:e.id,x:e,c:e.creado||0})).concat(S.gastos.filter(g=>g.conductorId===p.id&&g.deChofer).map(g=>({t:'g',f:g.fecha,id:g.id,x:g,c:g.creado||0}))).sort((a,b)=>(b.f||'').localeCompare(a.f||'')||b.c-a.c).slice(0,8);
    const filas=mov.map(m=>{
      const nom=m.t==='e'?'Entrega':lab(CAT_GASTO,m.x.categoria)+(m.x.dias?' ('+nf.format(m.x.dias)+' días)':'');
      const monto=m.t==='e'?[m.x.bs?money(m.x.bs,'BOB'):'',m.x.usd?money(m.x.usd,'USD'):''].filter(Boolean).join(' · '):money(m.x.monto,m.x.moneda);
      return `<div class="kv s mov" ${rowAttr(m.t==='e'?'editEntrega':'editGasto',m.id)}><span>${fcorta(m.f)} · ${esc(nom)}</span><span>${m.t==='e'?'+ ':'− '}${monto}</span></div>`;
    }).join('');
    return `<div class="card"><div class="truck-h"><h3>${esc(p.nombre)}</h3></div><div class="s">${cam?'Maneja '+camName(cam)+(cam.placa?' · '+esc(cam.placa):''):'Sin camión asignado'}</div>
      <div style="margin-top:8px"><div class="kv"><span>Entregado</span>${fmtT(tE,{noEq:1})}</div><div class="kv"><span>Gastado</span>${fmtT(tG,{noEq:1})}</div><div class="kv"><b>Saldo</b>${fmtT(tS,{signed:1,noEq:1})}</div></div>
      ${CUR.filter(k=>ct[k].ent||ct[k].gas).map(k=>`<p class="s" style="margin:4px 0">${esc(textoSaldo(ct[k].saldo,k))}</p>`).join('')}
      <p style="margin:10px 0 0"><b>Próxima entrega sugerida: ${esc(txtT(sg))}</b></p>
      <div class="acts" style="margin:10px 0">${btn('nuevaEntrega','Anotar entrega','sm primary',p.id)}${btn('nuevoTaller','Días de taller','sm',p.id)}</div>
      ${filas?'<div class="lbl" style="margin:6px 0 4px">Últimos movimientos</div>'+filas:''}</div>`;
  }).join('');
  return head('Cuenta de choferes',btn('tarifas','Cambiar tarifas'))
   +'<p class="note" style="font-size:16px">Lo que se le entregó a cada chofer, lo que gastó y lo que queda por ajustar en el próximo viaje. Los días de taller o garaje también se anotan aquí.</p>'
   +(cards?`<div class="grid">${cards}</div>`:emptyBox('Sin choferes','Agrega a tus choferes en Camiones y choferes.'));
}
function vSueldos(){
  const per=S.ui.mes,activos=S.conductores.filter(p=>p.estado!=='inactivo');
  const cards=activos.map(p=>{
    const base=byId(S.sueldosBase,p.id),t=sueldoMes(p.id,base,S.sueldos,per);
    const lin=CUR.filter(c=>Object.keys(t[c]).some(k=>t[c][k])).map(c=>{const x=t[c];
      return `<div class="kv"><span class="muted">${c==='USD'?'Dólares':'Bolivianos'}</span><span></span></div>`
       +[['Sueldo base',x.base],['Bonos',x.bonos],['Descuentos',-x.desc],['Adelantos y pagos',-x.pagado]].filter(r=>r[1]).map(r=>`<div class="kv"><span>${r[0]}</span><span class="amt">${money(r[1],c)}</span></div>`).join('')
       +`<div class="kv"><b>Saldo pendiente</b><b class="amt${x.saldo<0?' neg':''}">${money(x.saldo,c)}</b></div>`;}).join('');
    return `<div class="card"><div class="truck-h"><h3>${esc(p.nombre)}</h3></div>${lin||'<div class="s">Aún sin sueldo base ni pagos este mes.</div>'}<div class="acts" style="margin-top:10px">${btn('nuevoPago','Pago o adelanto','sm',p.id)}${btn('sueldoBase','Sueldo base','sm',p.id)}</div></div>`;
  }).join('');
  const pagos=S.sueldos.filter(p=>p.periodo===per).sort(byFecha);
  return head('Sueldos')+`<div class="monthnav"><button type="button" class="btn sm" data-act="mes" data-arg="-1" aria-label="Mes anterior">‹</button><span>${mesLabel(per)}</span><button type="button" class="btn sm" data-act="mes" data-arg="1" aria-label="Mes siguiente">›</button></div>`
   +(cards?`<div class="grid">${cards}</div>`:emptyBox('Sin conductores','Primero agrega a tus conductores en la sección Camiones.'))
   +`<h3 style="margin:18px 0 10px">Pagos de ${mesLabel(per)}</h3>`
   +(pagos.length?`<div class="card flush">${pagos.map(p=>{const q=condById(p.conductorId);return `<div class="row two" ${rowAttr('editPago',p.id)}><div class="main"><div class="t">${esc(lab(TIPO_PAGO,p.tipo))} · ${esc(q?q.nombre:'Conductor eliminado')}</div><div class="s">${fmtFecha(p.fecha)}${p.nota?' · '+esc(p.nota):''}</div></div><div class="right">${money(p.monto,p.moneda)}</div></div>`;}).join('')}</div>`:'<div class="card empty">Sin pagos este mes.</div>');
}
function vDeudas(){
  const grupo=(dir,tit)=>{
    const l=S.deudas.filter(d=>d.direccion===dir).sort((a,b)=>(saldoDeuda(a).saldo<=0)-(saldoDeuda(b).saldo<=0)||(a.vence||'9').localeCompare(b.vence||'9'));
    const tot=sumCur(l,d=>[[saldoDeuda(d).saldo,d.moneda]]);
    const cards=l.map(d=>{const s=saldoDeuda(d),hoy=todayStr(),venc=d.vence&&s.saldo>0&&d.vence<hoy;
      return `<div class="card"><div class="truck-h"><h3>${esc(d.contraparte)}</h3>${s.saldo<=0?'<span class="pill good">Saldada</span>':venc?'<span class="pill bad">Vencida</span>':''}</div><div class="s">${esc(d.concepto||'')}${d.vence?' · vence '+fmtFecha(d.vence):''}</div>
      <div class="kv"><span>Monto original</span><span class="amt">${money(d.monto,d.moneda)}</span></div><div class="kv"><span>Abonado</span><span class="amt">${money(s.abonado,d.moneda)}</span></div><div class="kv"><b>Saldo</b><b class="amt">${money(Math.max(0,s.saldo),d.moneda)}</b></div>
      ${(d.abonos||[]).map((a,i)=>`<div class="kv s"><span>Abono ${fmtFecha(a.fecha)}</span><span>${money(a.monto,d.moneda)} ${writeOk()?`<button type="button" class="btn sm" data-act="quitarAbono" data-id="${esc(d.id)}" data-arg="${i}" data-confirm="1">Quitar</button>`:''}</span></div>`).join('')}
      <div class="acts" style="margin-top:10px">${s.saldo>0?btn('abono','Registrar abono','sm primary',d.id):''}${btn('editDeuda','Editar','sm',d.id)}</div></div>`;}).join('');
    return `<h3 style="margin:18px 0 6px">${tit}</h3><div class="sum"><span>Saldo pendiente:</span>${fmtT(tot,{noEq:1})}</div>${cards?`<div class="grid">${cards}</div>`:'<div class="card empty">Nada registrado.</div>'}`;
  };
  return head('Deudas',btn('nuevaDeuda','Registrar deuda','primary'))+grupo('debemos','Lo que debemos')+grupo('nosdeben','Lo que nos deben (incluye préstamos a conductores)');
}
/* ---------- formularios ---------- */
const optCam=()=>[{v:'',l:'Elegir camión'}].concat(S.camiones.map(c=>({v:c.id,l:(c.alias||'Camión')+(c.placa?' · '+c.placa:'')+(c.estado==='inactivo'?' (inactivo)':'')})));
const optCond=()=>[{v:'',l:'Sin conductor'}].concat(S.conductores.map(p=>({v:p.id,l:p.nombre})));
const optEstado=[{v:'activo',l:'Activo'},{v:'inactivo',l:'Inactivo'}];
const refs=(col,key,id)=>S[col].filter(x=>x[key]===id).length;
function form(col,ex,cfg){
  cfg.onSave=d=>{const m=Object.assign({},cfg.extra||{},d);return saveDoc(col,ex,cfg.prep?cfg.prep(m):m);};
  if(ex&&!cfg.noDelete)cfg.onDelete=()=>delDoc(col,ex.id);
  openSheet(cfg);
}
function formCamion(ex){
  const n=ex?refs('viajes','camionId',ex.id)+refs('gastos','camionId',ex.id)+refs('mant','camionId',ex.id):0;
  form('camiones',ex,{title:ex?'Editar camión':'Agregar camión',values:ex||{tipo:'carga',estado:'activo'},noDelete:n>0,
    note:n>0?'Tiene '+n+' registros. Para conservar el historial, márcalo como Inactivo en vez de eliminarlo.':'',
    fields:[{key:'alias',label:'Nombre o alias',req:1,half:1},{key:'placa',label:'Placa',half:1,hint:'Ej. 1314-NUN'},
    {key:'tipo',label:'Tipo',type:'select',options:[{v:'carga',l:'Carga'},{v:'cisterna',l:'Cisterna'}],half:1},{key:'conductorId',label:'Conductor',type:'select',options:optCond(),half:1},
    {key:'tambienCarga',label:'También se usa como carguero',type:'checkbox'},
    {key:'marca',label:'Marca',half:1},{key:'modelo',label:'Modelo',half:1},{key:'anio',label:'Año',type:'number',half:1},{key:'capacidad',label:'Capacidad',half:1,hint:'Ej. 28 Tm o 30.000 L'},
    {key:'soatVence',label:'SOAT vence',type:'date',half:1},{key:'itvVence',label:'Inspección técnica vence',type:'date',half:1},
    {type:'heading',label:'Avisos de mantenimiento (opcional)'},
    {key:'aceiteCadaViajes',label:'Aceite cada (viajes)',type:'number',half:1,hint:'Te avisa al acercarse'},{key:'llantasCadaViajes',label:'Llantas del tracto cada (viajes)',type:'number',half:1,hint:'Varía según la marca'},
    {key:'estado',label:'Estado',type:'select',options:optEstado,half:1},{key:'notas',label:'Notas',type:'textarea'}]});
}
function formConductor(ex){
  const n=ex?refs('camiones','conductorId',ex.id)+refs('viajes','conductorId',ex.id)+(S.admin?refs('sueldos','conductorId',ex.id):0):0;
  form('conductores',ex,{title:ex?'Editar conductor':'Agregar conductor',values:ex||{estado:'activo'},noDelete:n>0,
    note:n>0?'Tiene registros asociados. Márcalo como Inactivo para conservar el historial.':'',
    fields:[{key:'nombre',label:'Nombre completo',req:1},{key:'telefono',label:'Teléfono',half:1},{key:'ci',label:'Carnet de identidad',half:1},
    {key:'licenciaCat',label:'Categoría de licencia',half:1},{key:'licenciaVence',label:'Licencia vence',type:'date',half:1},
    {key:'estado',label:'Estado',type:'select',options:optEstado,half:1},{key:'notas',label:'Notas',type:'textarea'}]});
}
function formGastoViaje(ex,vj,cat,condId){
  cat=cat||(ex&&ex.categoria)||'peaje';
  const t=tar(),cid=ex?(ex.conductorId||''):((vj&&vj.conductorId)||condId||'');
  const extra={viajeId:vj?vj.id:((ex&&ex.viajeId)||null),camionId:vj?vj.camionId:((ex&&ex.camionId)||null),conductorId:cid||null,deChofer:true,categoria:cat};
  const titulo=(ex?'Cambiar: ':'Anotar: ')+lab(CAT_GASTO,cat);
  if(cat!=='viatico'&&cat!=='taller'){
    const usd=cat==='representacion';
    form('gastos',ex,{title:titulo,extra:extra,values:ex||{fecha:vj?vj.fecha:todayStr(),moneda:usd?'USD':'BOB',monto:usd?t.repUsd:null},
      note:usd?'Normalmente USD 50 o 60.':'',
      fields:[{key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'monto',label:'Monto',type:'number',req:1,gt0:1,miles:1,half:1},{key:'moneda',label:'Moneda',type:'select',options:OPT_MON,half:1},{key:'descripcion',label:cat==='tramites'?'Detalle (fotocopias, impresiones, pagos varios)':'Detalle'}]});
    return;
  }
  const lado0=ex&&ex.lado?ex.lado:'bolivia';
  const tarifaDe=l=>cat==='taller'?t.tallerDia:(l==='chile'?t.chiDia:t.bolDia);
  const monDe=l=>(cat==='viatico'&&l==='chile')?'USD':'BOB';
  const calc=()=>{
    const el=document.getElementById('f_total');if(!el)return 0;
    const lw=document.getElementById('f_lado'),l=lw?lw.value:'bolivia';
    const d=parseNum((document.getElementById('f_dias')||{}).value,false),r=parseNum((document.getElementById('f_tarifa')||{}).value,false);
    const tot=(d>0&&r>0)?r2(d*r):0;
    el.textContent=tot?money(tot,monDe(l)):'—';return tot;
  };
  const fields=[{key:'fecha',label:'Fecha',type:'date',req:1,half:1}];
  if(cat==='viatico')fields.push({key:'lado',label:'Lado',type:'select',options:[{v:'bolivia',l:'Boliviano · Bs '+t.bolDia+' por día'},{v:'chile',l:'Chileno · USD '+t.chiDia+' por día'}],half:1});
  else fields.push({key:'conductorId',label:'Chofer',type:'select',options:optCond().slice(1),req:1,half:1});
  fields.push({key:'dias',label:'Cantidad de días',type:'number',req:1,gt0:1,half:1,hint:'Puede ser 2.5'},{key:'tarifa',label:'Tarifa por día',type:'number',req:1,gt0:1,half:1},{key:'total',label:'Total',type:'info'},{key:'descripcion',label:'Nota'});
  form('gastos',ex,{title:titulo,extra:extra,
    values:ex||{fecha:vj?vj.fecha:todayStr(),lado:lado0,conductorId:cid,tarifa:tarifaDe(lado0)},
    note:cat==='taller'?'Días que el chofer fue al garaje o al mecánico sin viajar. Se ajusta en el próximo viaje.':'El total se calcula solo: días por tarifa.',
    onChange:(k,val)=>{if(k==='lado'&&!ex)setField('tarifa',tarifaDe(val));calc();},
    prep:d=>{const l=cat==='viatico'?(d.lado||'bolivia'):'bolivia';const o=Object.assign({},d,{lado:l,monto:r2(d.dias*d.tarifa),moneda:monDe(l)});if(cat==='taller'){const c=S.camiones.find(x=>x.conductorId===d.conductorId);o.camionId=c?c.id:null;}return o;},
    fields:fields});
  calc();
}
function formEntrega(ex,condId,viajeId){
  const vj=byId(S.viajes,viajeId||(ex&&ex.viajeId));
  const cid=ex?ex.conductorId:(condId||(vj&&vj.conductorId)||'');
  const sg=cid?sugerida(cid):{BOB:tar().baseBs,USD:tar().baseUsd};
  form('entregas',ex,{title:ex?'Cambiar entrega':'Anotar dinero entregado',values:ex||{fecha:todayStr(),conductorId:cid,bs:sg.BOB,usd:sg.USD},
    extra:{viajeId:vj?vj.id:((ex&&ex.viajeId)||null),camionId:vj?vj.camionId:((ex&&ex.camionId)||null)},
    note:'Dinero que se le da al chofer antes del viaje. El monto sugerido ya suma o descuenta lo que quedó del viaje anterior.',
    onChange:(k,val)=>{if(k==='conductorId'&&!ex&&val){const s=sugerida(val);setField('bs',s.BOB);setField('usd',s.USD);}},
    check:d=>(d.bs>0||d.usd>0)?'':'Escribe cuánto se entregó, en Bs o en USD.',
    fields:[{key:'conductorId',label:'Chofer',type:'select',options:optCond().slice(1),req:1},{key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'bs',label:'Bolivianos (Bs)',type:'number',miles:1,half:1},{key:'usd',label:'Dólares (USD)',type:'number',miles:1,half:1},{key:'nota',label:'Nota'}]});
}
function formTarifas(){
  const t=tar(),n=(k,l)=>({key:k,label:l,type:'number',req:1,gt0:1,miles:1});
  openSheet({title:'Tarifas de viáticos',note:'Se usan para calcular los días y las entregas. Cámbialas cuando suban o bajen.',values:t,
    fields:[n('bolDia','Viático por día, lado boliviano (Bs)'),n('chiDia','Viático por día, lado chileno (USD)'),n('tallerDia','Día de taller o garaje (Bs)'),n('repUsd','Gastos de representación (USD)'),n('diasChile','Días normales en Chile (para el viático inicial)'),n('baseBs','Entrega normal por viaje (Bs)'),n('baseUsd','Entrega normal por viaje (USD)')],
    onSave:d=>{if(!DB)throw {code:'unavailable'};return DB.doc('config/general').set(Object.assign({},S.config,{tarifas:d}));}});
}
/* ---------- viaje y sus gastos en un solo formulario ---------- */
const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const isG=k=>/^(m_|mm_|d_|e_)/.test(k);
const SLOTS_M=[['peaje','Peajes','BOB',''],['tramites','Trámites','BOB','Fotocopias, impresiones, pagos varios'],['reparacion','Reparación','BOB',''],['representacion','Representación','USD','Normalmente USD 50 o 60']];
const txtDif=t=>CUR.filter(c=>Math.abs(t[c])>0.004).map(c=>(t[c]>0?'Sobra ':'Falta ')+money(Math.abs(t[c]),c)).join(' y ')||'Justo, sin diferencia';
function docsViaje(vid){
  const gs=vid?gDeViaje(vid):[],cat=c=>gs.filter(g=>g.categoria===c),o={};
  SLOTS_M.forEach(s=>{o[s[0]]=cat(s[0]);});
  o.bol=cat('viatico').filter(g=>g.lado!=='chile');o.chi=cat('viatico').filter(g=>g.lado==='chile');
  o.ent=vid?eDeViaje(vid):[];
  return o;
}
function formViaje(ex,pre){
  const t=tar(),c0=camById(ex?ex.camionId:pre);
  const v=Object.assign({},ex||{fecha:todayStr(),camionId:pre||'',conductorId:c0?c0.conductorId||'':'',sentido:'A',origen:'La Paz',lugar:'Arica',contenedor:c0&&c0.tipo==='cisterna'?'cisterna':'40',moneda:'BOB'});
  const vid=ex?ex.id:newId('v'),creado=Date.now(),D=docsViaje(ex?ex.id:null);
  const base=cid=>cid?sugerida(cid):{BOB:t.baseBs,USD:t.baseUsd};
  SLOTS_M.forEach(s=>{v['mm_'+s[0]]=s[2];});
  const lockM={},lockD={};let lockE=null;
  const tarBol=(D.bol[0]&&D.bol[0].tarifa)||t.bolDia,tarChi=(D.chi[0]&&D.chi[0].tarifa)||t.chiDia;
  if(!ex){
    const s=base(v.conductorId);
    v.e_bs=s.BOB||null;v.e_usd=s.USD||null;v.d_chi=t.diasChile;v.m_representacion=t.repUsd;
  }else{
    SLOTS_M.forEach(s=>{const ds=D[s[0]];if(ds.length>1)lockM[s[0]]=sumCur(ds,gastoPairs);else if(ds.length===1){v['m_'+s[0]]=ds[0].monto;v['mm_'+s[0]]=ds[0].moneda==='USD'?'USD':'BOB';}});
    [['bol',D.bol],['chi',D.chi]].forEach(x=>{const ds=x[1];if(ds.length>1||(ds.length===1&&!(ds[0].dias>0)))lockD[x[0]]=sumCur(ds,gastoPairs);else if(ds.length===1)v['d_'+x[0]]=ds[0].dias;});
    if(D.ent.length>1){lockE={BOB:0,USD:0};D.ent.forEach(e=>{lockE.BOB+=Number(e.bs)||0;lockE.USD+=Number(e.usd)||0;});}
    else if(D.ent.length===1){v.e_bs=D.ent[0].bs||null;v.e_usd=D.ent[0].usd||null;}
  }
  const varios=tt=>'Varios registros: '+txtT(tt)+'. Se cambian en «Gastos de un viaje».';
  const N=(key,label,o)=>Object.assign({key:key,label:label,type:'number',half:1},o||{});
  const F=[
    {key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'camionId',label:'Camión',type:'select',options:optCam(),req:1,half:1},
    {key:'sentido',label:'¿Ida o vuelta?',type:'select',options:[{v:'A',l:'Ida (A…)'},{v:'DE',l:'Vuelta (De…)'}],half:1},{key:'contenedor',label:'Carga',type:'select',options:opts(CONT),half:1},
    {key:'origen',label:'Sale de',half:1,list:'lugares',hint:'Dónde parte el camión'},{key:'cargaEn',label:'Carga en',half:1,list:'lugares',hint:'Si pasa a cargar a otro lugar. Ej. Oruro'},
    {key:'lugar',label:'Ciudad o puerto de destino',list:'lugares'},
    {key:'mercaderia',label:'Mercadería',half:1,hint:'Ej. Castaña, Vidrio, Mineral'},{key:'cliente',label:'Cliente',half:1},
    {key:'consignatario',label:'Consignatario',half:1,hint:'A quién se entrega la carga'},N('pesoTm','Peso (Tm)'),
    N('flete','Flete',{miles:1}),{key:'moneda',label:'¿En qué moneda?',type:'select',options:OPT_MON,half:1},
    {type:'heading',label:'Dinero entregado al chofer'}];
  if(lockE){v.e_lock=varios(lockE);F.push({key:'e_lock',label:'Entregas del viaje',type:'info'});}
  else F.push(N('e_bs','Bolivianos (Bs)',{miles:1}),N('e_usd','Dólares (USD)',{miles:1}));
  F.push({type:'heading',label:'Gastos del viaje'});
  SLOTS_M.forEach(s=>{
    if(lockM[s[0]]){v['m_'+s[0]]=varios(lockM[s[0]]);F.push({key:'m_'+s[0],label:s[1],type:'info'});}
    else F.push(N('m_'+s[0],s[1],{miles:1,hint:s[3]||undefined}),{key:'mm_'+s[0],label:'Moneda',type:'select',options:OPT_MON,half:1});
  });
  [['bol','Días en Bolivia',tarBol,'Bs'],['chi','Días en Chile',tarChi,'USD']].forEach(x=>{
    if(lockD[x[0]]){v['d_'+x[0]]=varios(lockD[x[0]]);F.push({key:'d_'+x[0],label:'Viáticos '+(x[0]==='bol'?'en Bolivia':'en Chile'),type:'info'});}
    else F.push(N('d_'+x[0],x[1],{hint:'Viático '+x[3]+' '+nf.format(x[2])+' por día · puede ser 2.5'}),{key:'t_'+x[0],label:'Total',type:'info',half:1});
  });
  F.push({key:'tot_gas',label:'Total de gastos',type:'info'},{key:'tot_dif',label:'Entregado menos gastos',type:'info'},
    N('saldo','Lo que debe el cliente',{miles:1,more:1,hint:'Es el "Total dif" del cuaderno'}),{key:'devolucion',label:'Devolución del contenedor',half:1,more:1,hint:'Depósito o naviera en Chile'},
    {key:'factura',label:'Factura',half:1,more:1},{key:'conductorId',label:'Chofer',type:'select',options:optCond(),half:1,more:1,auto:1},
    {key:'cobrado',label:'Flete cobrado por completo',type:'checkbox',more:1},{key:'notas',label:'Notas',type:'textarea',more:1});
  const el=id=>document.getElementById('f_'+id);
  const val=id=>{const e=el(id);return e?e.value:'';};
  const num=(id,miles)=>{const e=el(id),n=e?parseNum(e.value,miles):null;return Number.isFinite(n)?n:0;};
  const txt=(id,s)=>{const e=el(id);if(e)e.textContent=s;};
  const calc=()=>{
    const gas={BOB:0,USD:0},ent=lockE?{BOB:lockE.BOB,USD:lockE.USD}:{BOB:num('e_bs',1),USD:num('e_usd',1)};
    SLOTS_M.forEach(s=>{const k=s[0];if(lockM[k]){gas.BOB+=lockM[k].BOB;gas.USD+=lockM[k].USD;return;}gas[val('mm_'+k)==='USD'?'USD':'BOB']+=num('m_'+k,1);});
    const tb=lockD.bol?0:r2(num('d_bol',0)*tarBol),tc=lockD.chi?0:r2(num('d_chi',0)*tarChi);
    if(lockD.bol){gas.BOB+=lockD.bol.BOB;gas.USD+=lockD.bol.USD;}if(lockD.chi){gas.BOB+=lockD.chi.BOB;gas.USD+=lockD.chi.USD;}
    gas.BOB+=tb;gas.USD+=tc;
    txt('t_bol',tb?money(tb,'BOB'):'—');txt('t_chi',tc?money(tc,'USD'):'—');
    txt('tot_gas',txtT(gas));txt('tot_dif',txtDif({BOB:r2(ent.BOB-gas.BOB),USD:r2(ent.USD-gas.USD)}));
  };
  const ponerEntrega=()=>{if(val('sentido')!=='A')return;const s=base(val('conductorId'));setField('e_bs',s.BOB||'');setField('e_usd',s.USD||'');};
  async function guardar(d){
    if(!DB)throw {code:'unavailable'};
    const vd={},g={};Object.keys(d).forEach(k=>{(isG(k)?g:vd)[k]=d[k];});
    const cid=vd.conductorId||null,cam=vd.camionId||null;
    const sin=o=>{const r=Object.assign({},o);delete r.id;return r;};
    const ops=[{col:'viajes',id:vid,data:ex?Object.assign(sin(ex),vd):Object.assign({},vd,{creado:creado}),prev:ex?sin(ex):null}];
    const baseG={viajeId:vid,camionId:cam,conductorId:cid,deChofer:true},baseE={viajeId:vid,camionId:cam,conductorId:cid},hechos=new Set();
    const fechaDe=doc=>(!doc||!ex||doc.fecha===ex.fecha)?vd.fecha:doc.fecha;
    const put=(col,ds,idNuevo,hay,make)=>{
      const doc=ds[0];
      if(hay){ops.push({col:col,id:doc?doc.id:idNuevo,data:Object.assign(doc?sin(doc):{creado:Date.now()},col==='gastos'?baseG:baseE,make(doc)),prev:doc?sin(doc):null});if(doc)hechos.add(doc.id);}
      else if(doc){ops.push({col:col,id:doc.id,del:1});hechos.add(doc.id);}
    };
    SLOTS_M.forEach(s=>{const k=s[0];if(lockM[k])return;const m=g['m_'+k];
      put('gastos',D[k],vid+'-'+k,m>0,doc=>({categoria:k,monto:r2(m),moneda:g['mm_'+k]==='USD'?'USD':'BOB',fecha:fechaDe(doc)}));});
    [['bol',D.bol,'diasBol','bolivia',tarBol,'BOB'],['chi',D.chi,'diasChi','chile',tarChi,'USD']].forEach(x=>{
      if(lockD[x[0]])return;const dd=g['d_'+x[0]];
      put('gastos',x[1],vid+'-'+x[2],dd>0,doc=>({categoria:'viatico',lado:x[3],dias:dd,tarifa:x[4],monto:r2(dd*x[4]),moneda:x[5],fecha:fechaDe(doc)}));
    });
    if(!lockE){const bs=g.e_bs||0,us=g.e_usd||0;put('entregas',D.ent,vid+'-ent',bs>0||us>0,doc=>({bs:bs,usd:us,fecha:fechaDe(doc)}));}
    if(ex){
      [['gastos',gDeViaje(ex.id)],['entregas',eDeViaje(ex.id)]].forEach(p=>p[1].forEach(x=>{
        if(hechos.has(x.id))return;
        if((x.camionId||null)!==cam||(x.conductorId||null)!==cid)ops.push({col:p[0],id:x.id,data:Object.assign(sin(x),{camionId:cam,conductorId:cid})});
      }));
    }
    for(const o of ops){
      if(o.prev&&JSON.stringify(o.prev)===JSON.stringify(o.data))continue;
      const ref=DB.collection(o.col).doc(o.id);if(o.del)await ref.delete();else await ref.set(o.data);
    }
  }
  const conHijos=ex&&(gDeViaje(ex.id).length||eDeViaje(ex.id).length);
  openSheet({title:ex?'Cambiar viaje y gastos':'Anotar viaje y gastos',values:v,fields:F,
    note:'Anota la ida y la vuelta por separado, como en el cuaderno. El dinero entregado y los gastos normales se anotan con la ida.',
    onChange:(k,x)=>{
      if(!ex){
        if(k==='camionId'){const c=camById(x);if(c){setField('conductorId',c.conductorId||'');setField('contenedor',c.tipo==='cisterna'?'cisterna':'40');}ponerEntrega();}
        if(k==='conductorId')ponerEntrega();
        if(k==='sentido'){
          setField('origen',x==='DE'?val('lugar'):'La Paz');
          const A=x==='A',s=base(val('conductorId'));
          setField('e_bs',A&&s.BOB?s.BOB:'');setField('e_usd',A&&s.USD?s.USD:'');setField('d_chi',A?t.diasChile:'');setField('d_bol','');setField('m_representacion',A?t.repUsd:'');
        }
      }
      calc();
    },
    onSave:guardar,
    onDelete:ex?async()=>{
      for(const g of gDeViaje(ex.id))await delDoc('gastos',g.id);
      for(const e of eDeViaje(ex.id))await delDoc('entregas',e.id);
      await delDoc('viajes',ex.id);
    }:null,
    delArmed:conHijos?'Confirmar: se borra el viaje y sus gastos':''});
  calc();
}
function formGasto(ex,pre){
  form('gastos',ex,{title:ex?'Editar gasto':'Anotar gasto',values:ex||{fecha:todayStr(),camionId:pre||'',categoria:'combustible',moneda:'BOB'},
    fields:[{key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'camionId',label:'Camión',type:'select',options:optCam(),req:1,half:1},
    {key:'categoria',label:'Categoría',type:'select',options:opts(CAT_GASTO.filter(k=>k[0]!=='viatico'&&k[0]!=='taller')),half:1},{key:'descripcion',label:'Detalle o proveedor',half:1},
    {key:'monto',label:'Monto',type:'number',req:1,gt0:1,miles:1,half:1},{key:'moneda',label:'Moneda',type:'select',options:OPT_MON,half:1}]});
}
function formMant(ex,pre,tipo){
  form('mantenimientos',ex,{title:ex?'Editar mantenimiento':'Anotar mantenimiento',values:ex||{fecha:todayStr(),camionId:pre||'',tipo:tipo||'aceite',moneda:'BOB'},
    note:'El costo se cuenta una sola vez aquí. Para llantas registra las del tracto: la app cuenta los viajes desde ese cambio.',
    fields:[{key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'camionId',label:'Camión',type:'select',options:optCam(),req:1,half:1},
    {key:'tipo',label:'Tipo',type:'select',options:opts(TIPO_MANT),half:1},{key:'cantidad',label:'Cantidad',type:'number',half:1,hint:'Ej. cuántas llantas'},
    {key:'monto',label:'Costo',type:'number',miles:1,half:1},{key:'moneda',label:'Moneda',type:'select',options:OPT_MON,half:1},
    {key:'detalle',label:'Detalle',half:1,hint:'Marca, posición, tipo de aceite'},{key:'proveedor',label:'Proveedor',half:1}]});
}
function formPago(ex,pre){
  form('sueldos',ex,{title:ex?'Editar pago':'Pago o adelanto',values:ex||{fecha:todayStr(),conductorId:pre||'',tipo:'adelanto',periodo:S.ui.mes,moneda:(byId(S.sueldosBase,pre)||{}).moneda||'BOB'},
    fields:[{key:'conductorId',label:'Conductor',type:'select',options:optCond().slice(1),req:1},{key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'periodo',label:'Sueldo del mes',type:'month',req:1,half:1,hint:'Formato 2026-11'},
    {key:'tipo',label:'Tipo',type:'select',options:opts(TIPO_PAGO)},{key:'monto',label:'Monto',type:'number',req:1,gt0:1,miles:1,half:1},{key:'moneda',label:'Moneda',type:'select',options:OPT_MON,half:1},{key:'nota',label:'Nota'}]});
}
function formBase(id){
  const p=condById(id),b=byId(S.sueldosBase,id)||{moneda:'BOB'};
  openSheet({title:'Sueldo base de '+(p?p.nombre:''),values:b,fields:[{key:'monto',label:'Sueldo mensual',type:'number',req:1,gt0:1,miles:1,half:1},{key:'moneda',label:'Moneda',type:'select',options:OPT_MON,half:1}],
    onSave:d=>{if(!DB)throw {code:'unavailable'};return DB.collection('sueldos_base').doc(id).set(d);}});
}
function formDeuda(ex){
  form('deudas',ex,{title:ex?'Editar deuda':'Registrar deuda',values:ex||{fecha:todayStr(),direccion:'debemos',moneda:'BOB'},
    fields:[{key:'direccion',label:'Tipo',type:'select',options:[{v:'debemos',l:'Debemos'},{v:'nosdeben',l:'Nos deben'}]},{key:'contraparte',label:'A quién o quién',req:1},{key:'concepto',label:'Concepto'},
    {key:'monto',label:'Monto',type:'number',req:1,gt0:1,miles:1,half:1},{key:'moneda',label:'Moneda',type:'select',options:OPT_MON,half:1},{key:'fecha',label:'Fecha',type:'date',half:1},{key:'vence',label:'Vence',type:'date',half:1}]});
}
function formAbono(id){
  const d=byId(S.deudas,id);if(!d)return;
  openSheet({title:'Abono a '+d.contraparte,values:{fecha:todayStr()},fields:[{key:'fecha',label:'Fecha',type:'date',req:1,half:1},{key:'monto',label:'Monto ('+(d.moneda==='USD'?'USD':'Bs')+')',type:'number',req:1,gt0:1,miles:1,half:1}],
    onSave:x=>{if(!DB)throw {code:'unavailable'};return DB.collection('deudas').doc(id).update({abonos:(d.abonos||[]).concat([{fecha:x.fecha,monto:x.monto}])});}});
}
function formTC(){
  openSheet({title:'Tipo de cambio',note:'Solo se usa para mostrar equivalentes en Bs. Los registros siguen en su moneda original.',values:{tipoCambio:S.config.tipoCambio},
    fields:[{key:'tipoCambio',label:'Bs por 1 USD',type:'number',hint:'Puedes escribir punto o coma. Ejemplo: 6.96'}],
    onSave:d=>{if(!DB)throw {code:'unavailable'};return DB.doc('config/general').set(Object.assign({},S.config,{tipoCambio:d.tipoCambio}));}});
}

/* ---------- acciones y eventos ---------- */
const ACT={
  tab:a=>{S.ui.tab=a.arg;S.ui.detalle=null;S.ui.viajeId=null;render();window.scrollTo(0,0);},
  periodo:a=>{S.ui.periodo=a.arg;render();},filtro:a=>{S.ui.filtro=a.arg;render();},
  verCamion:a=>{S.ui.tab='camiones';S.ui.detalle=a.id;render();window.scrollTo(0,0);},
  volver:()=>{S.ui.detalle=null;render();},mes:a=>{S.ui.mes=addMonths(S.ui.mes,+a.arg);render();},mesV:a=>{S.ui.mesV=S.ui.mesV==='todo'?monthOf(todayStr()):addMonths(S.ui.mesV,+a.arg);render();},mesTodo:()=>{S.ui.mesV=S.ui.mesV==='todo'?monthOf(todayStr()):'todo';render();},tc:formTC,abrirHoja:a=>{S.ui.tab='gviaje';S.ui.viajeId=a.id;render();window.scrollTo(0,0);},otroViaje:()=>{S.ui.viajeId=null;render();},verMas:()=>{S.ui.verMas=true;render();},nuevoGastoV:a=>formGastoViaje(null,byId(S.viajes,a.id),a.arg),nuevaEntrega:a=>formEntrega(null,a.id,a.arg),editEntrega:a=>formEntrega(byId(S.entregas,a.id)),nuevoTaller:a=>formGastoViaje(null,null,'taller',a.id),tarifas:formTarifas,limpiarQ:()=>{S.ui.q='';const i=$('#q');if(i){i.value='';i.focus();}const c=$('#vcuerpo');if(c)c.innerHTML=cuerpoViajes();const b=$('#qclear');if(b)b.hidden=true;},
  nuevoCamion:()=>formCamion(),editCamion:a=>formCamion(byId(S.camiones,a.id)),
  nuevoConductor:()=>formConductor(),editConductor:a=>formConductor(byId(S.conductores,a.id)),
  nuevoViaje:a=>formViaje(null,a.id),editViaje:a=>formViaje(byId(S.viajes,a.id)),
  nuevoGasto:a=>formGasto(null,a.id),editGasto:a=>{const g=byId(S.gastos,a.id);if(!g)return;if(g.viajeId||g.deChofer)formGastoViaje(g,byId(S.viajes,g.viajeId),g.categoria);else formGasto(g);},
  nuevoMant:a=>formMant(null,a.id,a.arg),editMant:a=>formMant(byId(S.mant,a.id)),
  nuevoPago:a=>formPago(null,a.id),editPago:a=>formPago(byId(S.sueldos,a.id)),sueldoBase:a=>formBase(a.id),
  nuevaDeuda:()=>formDeuda(),editDeuda:a=>formDeuda(byId(S.deudas,a.id)),abono:a=>formAbono(a.id),
  quitarAbono:async a=>{const d=byId(S.deudas,a.id);if(!d||!DB)return;try{await DB.collection('deudas').doc(a.id).update({abonos:(d.abonos||[]).filter((x,i)=>i!==+a.arg)});}catch(e){}}
};
document.addEventListener('click',async e=>{
  if(sheetCfg&&e.target.closest('[data-close]')){closeSheet();return;}
  const del=e.target.closest('[data-del]');
  if(del&&sheetCfg){
    if(del.dataset.armed!=='1'){del.dataset.armed='1';del.textContent=(sheetCfg&&sheetCfg.delArmed)||'Confirmar eliminación';return;}
    try{await sheetCfg.onDelete();closeSheet();}catch(ex){showErr(errMsg(ex));}return;
  }
  const el=e.target.closest('[data-act]');if(!el)return;
  if(el.hasAttribute('data-confirm')&&el.dataset.armed!=='1'){el.dataset.armed='1';el.textContent='¿Quitar?';setTimeout(()=>{el.dataset.armed='';el.textContent='Quitar';},4000);return;}
  const f=ACT[el.dataset.act];if(f)f({id:el.dataset.id,arg:el.dataset.arg,el:el});
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&sheetCfg){closeSheet();return;}
  if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('[role="button"][data-act]')){e.preventDefault();e.target.click();}
});
document.addEventListener('change',e=>{if(sheetCfg&&sheetCfg.onChange&&e.target.closest('#sheetForm'))sheetCfg.onChange(e.target.name,e.target.value);});
document.addEventListener('input',e=>{if(sheetCfg&&sheetCfg.onChange&&e.target.matches('input')&&e.target.closest('#sheetForm'))sheetCfg.onChange(e.target.name,e.target.value);});
document.addEventListener('input',e=>{
  if(e.target.id!=='q')return;S.ui.q=e.target.value;
  const c=$('#vcuerpo');if(c)c.innerHTML=cuerpoViajes();const b=$('#qclear');if(b)b.hidden=!S.ui.q;
});
document.addEventListener('submit',async e=>{
  if(e.target.id!=='sheetForm'||!sheetCfg)return;e.preventDefault();
  const cfg=sheetCfg,r=readForm(),msg=validate(cfg.fields,r.out,r.bad)||(cfg.check?cfg.check(r.out):'');
  if(msg){showErr(msg);return;}
  const b=$('#saveBtn');b.disabled=true;showErr('');
  try{await cfg.onSave(r.out);closeSheet();}catch(ex){showErr(errMsg(ex));b.disabled=false;}
});

/* ---------- dibujo y arranque ---------- */
const TITLES={resumen:'Inicio',camiones:'Camiones y choferes',viajes:'Cuaderno de viajes',gastos:'Gastos',gviaje:'Gastos de un viaje',cuentas:'Cuenta de choferes',mant:'Aceite y llantas',sueldos:'Sueldos',deudas:'Deudas'};
function renderTabs(){
  const el=$('#tabs'),t=S.ui.tab;
  el.hidden=(t==='resumen');
  if(t==='resumen'){el.innerHTML='';return;}
  if(!el.firstChild)el.innerHTML='<button type="button" class="back" data-act="tab" data-arg="resumen">← Inicio</button><span class="where" id="where"></span>';
  const w=$('#where');if(w)w.textContent=TITLES[t]||'';
}
function renderNet(){
  const m={loading:['','Conectando…'],ok:['good','Datos al día'],slow:['warn','Sin respuesta todavía'],error:['bad','Sin conexión'],off:['bad','Sin base de datos']}[S.net]||['',''];
  $('#net').innerHTML=`<span class="dot ${m[0]}"></span><span>${m[1]}</span>`;
}
function render(){
  if(!S.admin&&(S.ui.tab==='sueldos'||S.ui.tab==='deudas'))S.ui.tab='resumen';renderTabs();renderNet();let h;
  if(S.net==='off')h=emptyBox('No se pudo abrir la base de datos','Revisa tu conexión y vuelve a iniciar sesión.');
  else if(!S.loaded.camiones)h=emptyBox(S.net==='error'||S.net==='slow'?'No se pueden leer los datos todavía':'Cargando tu flota…',S.net==='error'||S.net==='slow'?'Revisa tu conexión. La página sigue intentando.':'');
  else{
    let t=S.ui.tab;if(!S.admin&&(t==='sueldos'||t==='deudas'))t=S.ui.tab='resumen';
    h=({resumen:vResumen,camiones:vCamiones,viajes:vViajes,gastos:vGastos,gviaje:vGViaje,cuentas:vCuentas,mant:vMant,sueldos:vSueldos,deudas:vDeudas}[t]||vResumen)();
  }
  const _a=document.activeElement,_k=_a&&_a.id==='q'?[_a.selectionStart,_a.selectionEnd]:null;
  $('#view').innerHTML=h;
  if(_k){const i=$('#q');if(i){i.focus();try{i.setSelectionRange(_k[0],_k[1]);}catch(e){}}}
}
let raf=0;function sched(){if(raf)return;raf=requestAnimationFrame(()=>{raf=0;render();});}
async function boot(){
  render();
  const C=window.backend,timer=setTimeout(()=>{if(S.net==='loading'){S.net='slow';sched();}},10000);
  if(!C||typeof C.use!=='function'){S.net='off';sched();return;}
  let db=null,user=null;
  try{db=await C.use('db');user=await C.use('user');}catch(e){}
  if(!db){S.net='off';sched();return;}
  DB=db;
  if(user){try{S.admin=!!(await user.canEdit());const cw=await user.can('data.write');S.canWrite=cw==null?null:!!cw;}catch(e){}}
  const sub=(name,key)=>db.collection(name).onSnapshot(snap=>{
    S[key]=snap.docs.map(d=>Object.assign({},d.data(),{id:d.id}));S.loaded[key]=true;
    if(!snap.metadata.fromCache){S.net='ok';clearTimeout(timer);}sched();
  },()=>{S.net='error';sched();});
  [['camiones','camiones'],['conductores','conductores'],['viajes','viajes'],['gastos','gastos'],['entregas','entregas'],['mantenimientos','mant']].forEach(x=>sub(x[0],x[1]));
  if(S.admin)[['sueldos','sueldos'],['sueldos_base','sueldosBase'],['deudas','deudas']].forEach(x=>sub(x[0],x[1]));
  db.doc('config/general').onSnapshot(s=>{S.config=s.exists?s.data():{};sched();},()=>{});
  sched();
}
boot();
})();
