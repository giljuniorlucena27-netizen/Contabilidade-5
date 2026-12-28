// Mobile-first acceptance audit: run node mobile-audit.cjs --static or --browser.
// Browser mode requires Playwright and an installed WebKit (preferred iPhone engine)
// or Chromium (fallback). No customer data or network service used.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const DIR=__dirname;
const read=n=>fs.readFileSync(path.join(DIR,n),'utf8');
const devices=[
  {width:320,height:568,label:'iPhone SE (compact)'},
  {width:375,height:667,label:'iPhone SE / 8'},
  {width:390,height:844,label:'iPhone 13/14'},
  {width:430,height:932,label:'iPhone 15 Plus/Pro Max'}
];
const routes=['dashboard','sales','stock','clients','more','finance','settings'];
function staticAudit(){
 const index=read('index.html'), css=read('style.css'), ui=read('ui.js'), manifest=JSON.parse(read('manifest.json'));
 assert.match(index,/<meta[^>]+name=["']viewport["'][^>]+content=["'][^"']*width=device-width[^"']*viewport-fit=cover/i,'Viewport e safe area iOS');
 assert.equal(manifest.display,'standalone','PWA em modo standalone');
 assert.match(css,/env\(safe-area-inset-bottom/i,'Reserva inferior para indicador inicial do iPhone');
 assert.match(css,/position\s*:\s*fixed\b/i,'Navegação/elemento fixo declarado (geometria deve ser confirmada pelo navegador)');
 assert.match(css,/\b44px\b/i,'Alvo de toque 44px declarado (não prova tamanho efetivo)');
 assert.match(css,/\b16px\b/i,'Texto de controle 16px declarado (não prova tamanho efetivo)');
 for(const id of ['nav','view','dialog','dialog-close','dialog-title','dialog-body','toast']) assert.match(index,new RegExp('id=["\']'+id+'["\']'),'Identificador essencial '+id);
 assert.match(ui,/["']more["']/,'Rota Mais');
 for(const act of ['new-sale','new-client','new-product','view-client','edit-sale','cancel-sale','stock-plus'])assert.ok(ui.includes('"'+act+'"')||ui.includes("'"+act+"'"),'Ação preservada '+act);
 console.log('PASS STATIC: viewport, modo standalone, declaração de safe area, dimensões CSS, IDs, ações e rota Mais. Não mede layout real.');
}
function templateAudit(){
 const vm=require('node:vm'), C=require('./core.js');
 let data=C.empty(), day=C.today();
 data=C.addProduct(data,{brand:'MARCA AUDIT',model:'MODELO AUDIT',flavor:'A',qty:20,cost:7000,price:12000,min:2});
 data=C.addClient(data,{name:'Ana QA',phone:'83990001234',createdAt:day});
 data=C.addClient(data,{name:'Beto QA',phone:'83990004321',createdAt:day});
 data=C.saveSale(data,{clientId:data.clients[0].id,date:day,items:[{productId:data.products[0].id,qty:2}],payment:'Pix'});
 const map=new Map(),docEvents={},winEvents={},make=()=>({innerHTML:'',textContent:'',className:'',open:false,style:{},querySelector(){return null},querySelectorAll(){return []},addEventListener(){},showModal(){this.open=true},close(){this.open=false},focus(){},setSelectionRange(){}});
 const document={querySelector(s){if(s==='#import-form')return null;if(!map.has(s))map.set(s,make());return map.get(s)},addEventListener(n,f){docEvents[n]=f}};
 const location={hash:'#dashboard',protocol:'http:',hostname:'test.invalid'}, Core={...C,load:()=>JSON.parse(JSON.stringify(data)),save:d=>{data=d;return d}}, window={Core,addEventListener(n,f){winEvents[n]=f},scrollTo(){}};
 vm.runInContext(read('ui.js'),vm.createContext({window,document,location,navigator:{onLine:true},console,confirm:()=>true,setTimeout:()=>1,clearTimeout:()=>{},encodeURIComponent,decodeURIComponent}),{filename:'ui.js'});
 const html=()=>document.querySelector('#view').innerHTML, nav=()=>document.querySelector('#nav').innerHTML;
 const go=(name)=>{location.hash='#'+name;winEvents.hashchange();return html()};
 const click=(a,id)=>docEvents.click({target:{closest:()=>({dataset:{action:a,id}})}});
 assert.deepEqual([...nav().matchAll(/href="#([^"]+)"/g)].map(x=>x[1]),['dashboard','sales','stock','clients','more'],'cinco destinos reais');
 const expected={dashboard:'Resumo da operação',sales:'Histórico de vendas',stock:'Controle de estoque',clients:'Carteira de clientes',more:'Mais recursos',finance:'Resultado financeiro',settings:'Importar dados'};
 for(const [route,label] of Object.entries(expected)){assert.ok(go(route).includes(label),'Tela '+route);assert.equal((nav().match(/aria-current="page"/g)||[]).length,1,'uma seleção atual '+route)}
 for(const route of ['sales','stock','clients','finance']){const contents=go(route);assert.ok(!/<table[ >]/.test(contents),'Tabela desktop não é layout principal '+route)}
 let contents=go('more');for(const dest of ['finance','settings']){assert.ok(contents.includes('data-id="'+dest+'"'),'Menu Mais contém '+dest);click('navigate',dest);assert.equal(location.hash,dest,'evento navegar '+dest);go(dest);assert.match(nav(),/href="#more" class="active"/);contents=go('more')}
 const original=go('clients');
 docEvents.input({target:{type:'search',dataset:{state:'clientSearch'},value:'Ana QA'}});
 assert.match(document.querySelector('#client-results').innerHTML,/Ana QA/);
 assert.doesNotMatch(document.querySelector('#client-results').innerHTML,/Beto QA/);
 assert.equal(html(),original,'pesquisa não recria tela inteira e perde o teclado');
 click('view-client',data.clients[0].id);
 assert.match(document.querySelector('#dialog-body').innerHTML,/Histórico completo de vendas/);
 console.log('PASS TEMPLATE: sete áreas, cinco destinos/seleção e navegação Mais, listas nativas sem tabelas, busca CRM atualiza apenas resultados, ficha cliente. DOM simulado; sem geometria.');
}
const fileMap={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/ui.js':'ui.js','/core.js':'core.js','/sw.js':'sw.js','/manifest.json':'manifest.json','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png'};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
async function browserAudit(){
 let p;try{p=require('playwright')}catch{throw Error('Playwright não instalado; modo browser não executado')}
 const browserName=process.env.BROWSER_ENGINE||'webkit';
 const engine=p[browserName];if(!engine)throw Error('Engine Playwright inválido: '+browserName);
 const exe=process.env.BROWSER_PATH||engine.executablePath();
 if(!fs.existsSync(exe))throw Error('Executável do navegador ausente: '+exe+'. Execute com um WebKit/Chromium instalado; auditoria visual/e2e NÃO executada.');
 const server=http.createServer((req,res)=>{const file=fileMap[new URL(req.url,'http://localhost').pathname];if(!file){res.writeHead(404);res.end();return}res.setHeader('Content-Type',mime[path.extname(file)]);fs.createReadStream(path.join(DIR,file)).pipe(res)});
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/';
  browser=await engine.launch({headless:true,...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{}),...(browserName==='chromium'?{args:['--no-sandbox']}: {})});
  for(const device of devices){
   const context=await browser.newContext({viewport:{width:device.width,height:device.height},isMobile:true,hasTouch:true,deviceScaleFactor:2,acceptDownloads:true});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
   await page.goto(url);await page.waitForSelector('#view');
   await page.evaluate(()=>{
    let d=Core.empty();const now=Core.today();
    d=Core.addProduct(d,{brand:'MARCA TESTE',model:'MODELO TESTE',flavor:'VARIANTE DE TESTE COM DESCRIÇÃO LONGA',qty:20,cost:7000,price:12000,min:2});
    d=Core.addProduct(d,{brand:'MARCA TESTE',model:'MODELO TESTE',flavor:'SEGUNDA VARIANTE',qty:15,cost:7000,price:12000,min:2});
    for(let i=0;i<14;i++)d=Core.addClient(d,{name:'Cliente fictício '+i+' com nome completo extenso',phone:'83900000'+String(i).padStart(3,'0'),createdAt:now});
    for(let i=0;i<7;i++)d=Core.saveSale(d,{clientId:d.clients[i].id,date:now,items:[{productId:d.products[0].id,qty:1,price:12000}],payment:'Pix'});
    d=Core.saveEntry(d,{type:'expense',date:now,description:'Despesa fictícia com texto extenso para verificar quebras de linha',category:'Testes',amount:1000});
    Core.save(d);
   });
   await page.reload();await page.waitForSelector('#view');
   const snap=()=>page.evaluate(()=>Core.load());
   const go=async(route)=>{
    const link=page.locator('#nav a[href="#'+route+'"]:visible').first();
    if(await link.count())await link.click();else await page.evaluate(r=>location.hash='#'+r,route);
    await page.waitForFunction(r=>location.hash==='#'+r,route);await page.waitForTimeout(60);
   };
   // All main surfaces use real measured browser geometry; no simulation.
   const measure=async(label,{checkNav=true}={})=>{
    const metrics=await page.evaluate(({checkNav})=>{
     const viewport=document.documentElement.clientWidth, height=window.innerHeight;
     const vis=e=>{const b=e.getBoundingClientRect(),s=getComputedStyle(e);return b.width>0&&b.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&!e.closest('[hidden]')};
     const buttons=[...document.querySelectorAll('#nav a,#nav button,#view button,#view a,#view summary,.header-actions button')].filter(e=>vis(e)&&!e.disabled);
     const touch=buttons.map(e=>{const r=e.getBoundingClientRect();return {label:(e.getAttribute('aria-label')||e.textContent).trim().slice(0,80),w:r.width,h:r.height}}).filter(x=>x.w<43.5||x.h<43.5);
     const fields=[...document.querySelectorAll('#view input,#view select,#view textarea')].filter(e=>vis(e)&&!e.disabled);
     const tinyFields=fields.map(e=>({label:e.getAttribute('aria-label')||e.name||e.id,size:parseFloat(getComputedStyle(e).fontSize)})).filter(x=>x.size<16);
     const nav=document.querySelector('#nav'), navItems=[...nav.querySelectorAll('a,button')].filter(vis);
     const nr=nav.getBoundingClientRect();
     const overflowElems=[...document.querySelectorAll('#view input,#view select,#view button,#view h1,#view h2,#view h3,#view .mobile-row')].filter(vis).filter(e=>{const r=e.getBoundingClientRect();return r.right>viewport+1||r.left< -1}).map(e=>(e.textContent||e.getAttribute('aria-label')||e.name||'').trim().slice(0,60)).slice(0,12);
     return {viewport,height,scroll:document.documentElement.scrollWidth,touch,tinyFields,navItems:navItems.length,navBottom:nr.bottom,navTop:nr.top,overflowElems};
    },{checkNav});
    assert.ok(metrics.scroll<=metrics.viewport+1,label+' overflow documento '+JSON.stringify(metrics));
    assert.deepEqual(metrics.overflowElems,[],label+' elemento ultrapassa viewport');
    assert.deepEqual(metrics.touch,[],label+' controles menores que 44 px');
    assert.deepEqual(metrics.tinyFields,[],label+' controles com fonte menor que 16 px (zoom iOS)');
    if(checkNav){
     assert.equal(metrics.navItems,5,label+' cinco destinos principais');
     assert.ok(metrics.navBottom<=metrics.height+1&&metrics.navBottom>=metrics.height-55,label+' nav fora da área de rodapé');
    }
   };
   const navBottom=async(label)=>{
    const result=await page.evaluate(()=>{
      // Test bottom-scroll safety, using the actual scrollable view or document.
      const nav=document.querySelector('#nav'),main=document.querySelector('#main-content'), view=document.querySelector('#view');
      const scrollers=[document.scrollingElement,main,view].filter(Boolean);
      for(const el of scrollers)el.scrollTop=el.scrollHeight;
      const actions=[...view.querySelectorAll('button,a,input,select,summary')].filter(e=>e.getBoundingClientRect().height>0&&!e.disabled);
      const e=actions.sort((a,b)=>a.getBoundingClientRect().bottom-b.getBoundingClientRect().bottom).at(-1);
      if(!e)return {ok:true};
      const r=e.getBoundingClientRect(), navTop=nav.getBoundingClientRect().top, y=Math.min(r.bottom-4,r.top+r.height/2),x=r.left+r.width/2;
      return {ok:r.bottom<=navTop+1&&(y<0||e===document.elementFromPoint(x,y)||e.contains(document.elementFromPoint(x,y))),label:e.textContent.trim().slice(0,40),bottom:r.bottom,navTop};
    });
    assert.equal(result.ok,true,label+' último controle encoberto: '+JSON.stringify(result));
   };
   for(const r of routes){await go(r);await measure(device.label+' / '+r);await navBottom(device.label+' / '+r)}
   // More must expose both hidden destinations without changing hashes manually.
   await go('more');
   for(const dest of ['finance','settings']){
    const l=page.locator('#view a[href="#'+dest+'"]:visible,#view button[data-action="navigate"][data-id="'+dest+'"]:visible').first();
    assert.equal(await l.count(),1,'Mais precisa acessar '+dest);
    await l.click();await page.waitForFunction(r=>location.hash==='#'+r,dest);await go('more');
   }
   const act=async(action,id=null)=>{let sel='button[data-action="'+action+'"]'+(id?'[data-id="'+id+'"]':'')+':visible';await page.locator(sel).first().click()};
   const ensureSheet=async(title)=>{
    await page.waitForSelector('#dialog[open]');const g=await page.evaluate(()=>{
      const d=document.querySelector('#dialog'),r=d.getBoundingClientRect(),c=document.querySelector('#dialog-close').getBoundingClientRect();
      const fields=[...d.querySelectorAll('input,select,textarea')].filter(e=>e.getBoundingClientRect().height>0&&!e.disabled);
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:innerWidth,h:innerHeight,closeW:c.width,closeH:c.height,smallFields:fields.filter(e=>parseFloat(getComputedStyle(e).fontSize)<16).map(e=>e.name||e.id),overflows:d.scrollWidth>d.clientWidth+1};
    });
    assert.ok(g.left>=-1&&g.right<=g.w+1&&g.top>=-1&&g.bottom<=g.h+1,title+' sheet fora da tela '+JSON.stringify(g));
    assert.ok(g.closeW>=43.5&&g.closeH>=43.5,title+' botão fechar pequeno');
    assert.deepEqual(g.smallFields,[],title+' zoom de campos');
    assert.equal(g.overflows,false,title+' overflow horizontal na sheet');
   };
   // Real new sale linked to CRM + two product selections, edit then cancel.
   let state=await snap(), cid=state.clients[0].id, p1=state.products[0].id,p2=state.products[1].id, old1=state.products[0].qty,old2=state.products[1].qty;
   await go('sales');await act('new-sale');await ensureSheet('Nova venda');
   const qtyField=page.locator('#dialog [name=qty]').first();await qtyField.scrollIntoViewIfNeeded();await qtyField.focus();
   assert.equal(await qtyField.evaluate(e=>e===document.activeElement),true,'Foco no campo de quantidade');
   const fr=await qtyField.boundingBox();assert.ok(fr&&fr.y>=-1&&fr.y+fr.height<=device.height+1,'Campo focado fora do viewport');
   // Playwright headless does NOT simulate the physical iOS keyboard; on-device check is separate.
   // Exercise the search-result touch pickers (not merely selecting hidden values).
   await page.locator('#sale-client-search').fill('Cliente fictício 0');
   await act('pick-sale-client',cid);
   assert.equal(await page.locator('#dialog [name="clientId"]').inputValue(),cid);
   await page.locator('#sale-product-search').fill('VARIANTE DE TESTE COM DESCRIÇÃO LONGA');
   await act('pick-sale-product',p1);
   assert.equal(await page.locator('#dialog [name="productId"]').first().inputValue(),p1);
   await page.locator('#dialog [name="qty"]').first().fill('2');
   await page.locator('#sale-product-search').fill('SEGUNDA VARIANTE');await act('pick-sale-product',p2);
   assert.equal(await page.locator('#dialog [name="productId"]').last().inputValue(),p2);
   await page.locator('#dialog [name="qty"]').last().fill('3');
   await ensureSheet('Venda com dois itens');
   await page.locator('#dialog button[type=submit]').click();await page.waitForSelector('#dialog[open]',{state:'hidden'});
   state=await snap();const sale=state.sales.at(-1);
   assert.equal(sale.clientId,cid);assert.equal(sale.items.length,2);assert.equal(sale.items.reduce((a,i)=>a+i.price*i.qty,0),60000,'Receita nova da venda');assert.equal(await page.evaluate(cid=>Core.clientStats(Core.load(),cid).units30,cid),6,'CRM vinculado à venda');
   assert.equal(state.products.find(x=>x.id===p1).qty,old1-2);assert.equal(state.products.find(x=>x.id===p2).qty,old2-3);
   await go('clients');await act('view-client',cid);await ensureSheet('Ficha CRM');assert.match(await page.locator('#dialog').innerText(),/Cliente fictício 0/);await page.locator('#dialog-close').click();
   await go('sales');
   // Editing/cancellation may be exposed from details; preserve access either way.
   if(!(await page.locator('button[data-action="edit-sale"][data-id="'+sale.id+'"]:visible').count()))await act('view-sale',sale.id);
   await act('edit-sale',sale.id);await ensureSheet('Editar venda');await page.locator('#dialog [name=qty]').first().fill('1');await page.locator('#dialog button[type=submit]').click();await page.waitForSelector('#dialog[open]',{state:'hidden'});
   state=await snap();assert.equal(state.products.find(x=>x.id===p1).qty,old1-1);
   if(!(await page.locator('button[data-action="cancel-sale"][data-id="'+sale.id+'"]:visible').count()))await act('view-sale',sale.id);
   await act('cancel-sale',sale.id);await page.waitForFunction(id=>Core.load().sales.find(x=>x.id===id).status==='cancelled',sale.id);
   state=await snap();assert.equal(state.products.find(x=>x.id===p1).qty,old1);assert.equal(state.products.find(x=>x.id===p2).qty,old2);
   // Search in CRM, then clear. The matching customer should remain available.
   await go('clients');
   const search=page.locator('#view input[data-state="clientSearch"]:visible').first();
   assert.equal(await search.count(),1,'Busca CRM acessível');
   await search.fill('Cliente fictício 0');
   assert.match(await page.locator('#view').innerText(),/Cliente fictício 0/);
   assert.doesNotMatch(await page.locator('#view').innerText(),/Cliente fictício 13/);
   await page.locator('#view input[data-state="clientSearch"]:visible').first().fill('');
   // Stock remains operable after all sale rollbacks, including direct adjustment.
   await go('stock');
   const stockSearch=page.locator('#view input[data-state="stockSearch"]:visible').first();
   if(await stockSearch.count())await stockSearch.fill('VARIANTE DE TESTE COM DESCRIÇÃO LONGA');
   const stockAction=page.locator('button[data-action="stock-add"][data-id="'+p1+'"]:visible,button[data-action="stock-plus"][data-id="'+p1+'"]:visible').first();
   if(!(await stockAction.count())){for(const summary of await page.locator('#view details:not([open]) > summary').all()){await summary.click().catch(()=>{})}}
   assert.equal(await stockAction.count(),1,'Ajuste de estoque acessível');
   await stockAction.click();await ensureSheet('Ajustar estoque');
   await page.locator('#dialog [name=operation]').selectOption('1');
   await page.locator('#dialog [name=qty]').fill('2');
   const reason=page.locator('#dialog [name=reason]');if(await reason.count())await reason.fill('Entrada fictícia para auditoria');
   await page.locator('#dialog button[type=submit]').click();await page.waitForSelector('#dialog[open]',{state:'hidden'});
   state=await snap();assert.equal(state.products.find(x=>x.id===p1).qty,old1+2);
   assert.deepEqual(errors,[],device.label+' erro de JS');
   console.log('PASS BROWSER '+browserName+' '+device.label+' '+device.width+'x'+device.height+' navegação, layout, toque, formulários, ficha CRM, venda, edição/cancelamento.');
   await context.close();
  }
 }finally{if(browser)await browser.close();server.close()}
}
(async()=>{const mode=process.argv[2]||'--static';if(mode==='--static'){staticAudit();templateAudit()}else if(mode==='--browser'){staticAudit();templateAudit();await browserAudit()}else throw Error('Use --static ou --browser')})().catch(e=>{console.error('AUDIT NOT PASSED:',e.message);process.exitCode=1});
