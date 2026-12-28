// Browser acceptance: run with Node + Playwright + Chromium available.
// Uses an isolated ephemeral server and browser; all data are fictional.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const files={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/ui.js':'ui.js','/core.js':'core.js','/sw.js':'sw.js','/manifest.json':'manifest.json','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png'};
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const server=http.createServer((req,res)=>{const file=files[new URL(req.url,'http://localhost').pathname];if(!file){res.writeHead(404);return res.end()}res.setHeader('Content-Type',MIME[path.extname(file)]);fs.createReadStream(path.join(__dirname,file)).pipe(res)});

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const url='http://127.0.0.1:'+server.address().port+'/';
  await page.goto(url);await page.waitForSelector('#view .metrics');
  assert.deepEqual(await page.locator('#nav a').evaluateAll(els=>els.map(el=>el.getAttribute('href'))),['#dashboard','#sales','#stock','#clients','#more']);
  const titles={dashboard:'Painel',sales:'Vendas',stock:'Estoque',clients:'Clientes',more:'Mais',finance:'Financeiro',settings:'Ajustes'};
  const nav=async section=>{
   const sub=['finance','settings'].includes(section),dest=sub?'more':section;
   await page.locator('#nav a[href="#'+dest+'"]').click();
   await page.waitForFunction(x=>location.hash==='#'+x,dest);
   if(sub){await page.locator('#view button[data-action=navigate][data-id="'+section+'"]').click();await page.waitForFunction(x=>location.hash==='#'+x,section);}
   await page.waitForFunction(x=>document.querySelector('#page-title').textContent===x,titles[section]);
   assert.equal(await page.locator('#nav a[aria-current=page]').getAttribute('href'),'#'+dest);
  };
  const act=async name=>page.locator('button[data-action="'+name+'"]:visible').first().click();
  const fill=async(name,v)=>page.locator('#dialog [name="'+name+'"]').first().fill(String(v));
  const db=()=>page.evaluate(()=>JSON.parse(localStorage.getItem(Core.KEY)));
  const submit=async()=>{await page.locator('#dialog button[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#dialog').open)};
  await nav('stock');await act('new-product');
  await fill('brand','MARCA TESTE');await fill('model','MODELO TESTE');await fill('flavor','VARIANTE A');await fill('qty',10);await fill('cost','70.00');await fill('price','120.00');await fill('min',1);await submit();
  let state=await db();assert.equal(state.products[0].qty,10);assert.equal(state.products[0].price,12000);
  // A busca troca apenas o resultado: input conserva foco, valor e identidade.
  const search=async(key,query)=>{
   const input=page.locator('[data-state="'+key+'"]');
   await input.evaluate(el=>el.dataset.testIdentity='original');await input.focus();
   await input.pressSequentially(query);
   assert.equal(await input.inputValue(),query);
   assert.equal(await input.evaluate(el=>document.activeElement===el&&el.dataset.testIdentity==='original'),true,'Busca perdeu foco/identidade: '+key);
   return input;
  };
  const stockSearch=await search('stockSearch','VARIANTE');
  await act('stock-add');assert.equal(await page.locator('#dialog [name=operation]').inputValue(),'1');
  await fill('qty',2);await fill('reason','Entrada teste');await submit();assert.equal((await db()).products[0].qty,12);
  await act('stock-subtract');assert.equal(await page.locator('#dialog [name=operation]').inputValue(),'-1');
  await fill('qty',2);await fill('reason','Saída teste');await submit();assert.equal((await db()).products[0].qty,10);
  await stockSearch.fill('');
  await nav('clients');await act('new-client');await fill('name','Cliente Fictício');await fill('phone','83900001111');await submit();
  state=await db();const cid=state.clients[0].id,pid=state.products[0].id;
  const clientSearch=await search('clientSearch','Fictício');
  assert.match(await page.locator('#client-results').innerText(),/Cliente Fictício/);await clientSearch.fill('');
  await act('new-sale');
  await page.locator('#sale-client-search').fill('Fictício');await act('pick-sale-client');
  assert.equal(await page.locator('#dialog [name=clientId]').inputValue(),cid);
  await page.locator('#sale-product-search').fill('VARIANTE');await act('pick-sale-product');
  assert.equal(await page.locator('#dialog [name=productId]').first().inputValue(),pid);
  await fill('qty',2);await fill('price','120.00');
  const costs=page.locator('details').filter({has:page.locator('[name=freight]')});assert.equal(await costs.evaluate(el=>el.open),false);
  await costs.locator('summary').click();await fill('freight','5.00');await submit();
  state=await db();assert.equal(state.products[0].qty,8);assert.equal(state.sales[0].items[0].qty,2);assert.equal(state.sales[0].clientId,cid);
  const financial=await page.evaluate(()=>Core.finance(Core.load()));assert.equal(financial.revenue,24000);assert.equal(financial.profit,9500);
  await nav('finance');assert.match(await page.locator('#view').innerText(),/240,00/);assert.match(await page.locator('#view').innerText(),/95,00/);
  await nav('clients');await act('view-client');assert.match(await page.locator('#dialog').innerText(),/Cliente Fictício/);assert.match(await page.locator('#dialog').innerText(),/VARIANTE A/);await page.locator('#dialog-close').click();
  await nav('sales');await act('view-sale');await page.locator('#dialog [data-action=edit-sale]').click();
  await fill('qty',3);await submit();state=await db();assert.equal(state.products[0].qty,7);
  await act('view-sale');await page.locator('#dialog [data-action=cancel-sale]').click();await page.waitForFunction(()=>Core.load().sales[0].status==='cancelled');state=await db();assert.equal(state.products[0].qty,10);
  assert.equal((await page.evaluate(()=>Core.finance(Core.load()))).revenue,0);
  for(const [width,height] of [[1280,800],[390,844],[320,640]]){
   await page.setViewportSize({width,height});
   for(const section of ['dashboard','sales','stock','clients','more','finance','settings']){
    await nav(section);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Page horizontally overflows: '+section+' at '+width);
   }
  }
  await page.setViewportSize({width:390,height:844});await act('new-sale');assert.equal(await page.locator('#dialog').evaluate(el=>el.getBoundingClientRect().right<=innerWidth),true);await page.locator('#dialog-close').click();
  // PWA install precache: wait for controller, then reload without network.
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:10000});await context.setOffline(true);await page.reload();await page.waitForSelector('#view');await nav('clients');assert.match(await page.locator('#view').innerText(),/Cliente Fictício/);
  assert.deepEqual(errors,[]);console.log('PASS: navegador — cadastro, buscas com foco preservado, ajuste de estoque, seleção por busca na venda, custos recolhidos, CRM, edição/cancelamento nos detalhes, financeiro pelo Mais, responsividade 1280/390/320 e recarga offline.');
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
