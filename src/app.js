import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
 collection, getDocs, query, orderBy, limit, addDoc, serverTimestamp, doc, getDoc,
 updateDoc, runTransaction, where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $=s=>document.querySelector(s);
const money=n=>Number(n||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateBR=v=>v?.toDate?v.toDate().toLocaleDateString("pt-BR"):(v?new Date(v).toLocaleDateString("pt-BR"):"—");
const loginScreen=$("#login-screen"),app=$("#app"),content=$("#page-content");
let signedUser=null,adminAllowed=false,productsCache=[],suppliersCache=[];
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();$("#login-error").textContent="";try{await signInWithEmailAndPassword(auth,$("#email").value.trim(),$("#password").value);}catch(err){$("#login-error").textContent=authMessage(err.code);}});
$("#logout").onclick=()=>signOut(auth);
onAuthStateChanged(auth,async user=>{
 signedUser=user;if(!user){loginScreen.classList.remove("hidden");app.classList.add("hidden");return;}
 try{const p=await getDoc(doc(db,"users",user.uid));adminAllowed=p.exists()&&p.data().role==="admin"&&p.data().active===true;}catch{adminAllowed=false;}
 if(!adminAllowed){await signOut(auth);$("#login-error").textContent="Usuário autenticado, mas não autorizado como administrador. Verifique users/{UID}.";return;}
 loginScreen.classList.add("hidden");app.classList.remove("hidden");$("#user-email").textContent=user.email||"Administrador";openPage("dashboard");
});
function authMessage(c){return({"auth/invalid-credential":"E-mail ou senha incorretos.","auth/too-many-requests":"Muitas tentativas. Aguarde e tente novamente.","auth/network-request-failed":"Falha de conexão. Verifique sua internet."})[c]||"Não foi possível entrar. Verifique o Firebase.";}
const pages={dashboard:["Visão geral",dashboard],products:["Produtos e estoque",productsPage],purchases:["Compras e fornecedores",purchasesPage],sales:["Vendas",salesPage],customers:["Clientes",customersPage],finance:["Financeiro",financePage],reports:["Relatórios",reportsPage],settings:["Configurações",settingsPage]};
$("#nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)openPage(b.dataset.page);});
function openPage(k){const [t,fn]=pages[k]||pages.dashboard;$("#page-title").textContent=t;document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===k));fn();}
function head(t,k,a=""){return `<div class="section-head"><div><p class="eyebrow">${k}</p><h2>${t}</h2></div>${a}</div>`;}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function getProducts(){const s=await getDocs(collection(db,"products"));productsCache=s.docs.map(d=>({id:d.id,...d.data()}));return productsCache;}
async function getSuppliers(){const s=await getDocs(query(collection(db,"suppliers"),orderBy("name")));suppliersCache=s.docs.map(d=>({id:d.id,...d.data()}));return suppliersCache;}
function metric(label,value,sub=""){return `<article class="metric"><span>${label}</span><strong>${value}</strong><small>${sub}</small></article>`;}
async function dashboard(){
 content.innerHTML=head("Resumo da operação","CONTROLE DE ESTOQUE E COMPRAS")+'<div class="cards" id="dash-cards"><article class="metric">Carregando...</article></div><div class="two-col"><div class="panel"><h3>Estoque baixo</h3><div id="low-stock">Carregando...</div></div><div class="panel"><h3>Compras recentes</h3><div id="recent-purchases">Carregando...</div></div></div><div class="panel"><h3>Ações rápidas</h3><div class="quick-actions"><button class="btn primary" data-go="purchases">＋ Registrar compra</button><button class="btn secondary" data-go="sales">＋ Registrar venda</button><button class="btn secondary" data-go="products">Cadastrar produto</button></div></div>';
 content.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>openPage(b.dataset.go));
 try{
 const [ps,buys,sales]=await Promise.all([getProducts(),getDocs(collection(db,"purchases")),getDocs(collection(db,"sales"))]);
 const stockValue=ps.reduce((a,p)=>a+Number(p.stock||0)*Number(p.unitCost||0),0),invested=buys.docs.reduce((a,d)=>a+Number(d.data().total||0),0);
 const low=ps.filter(p=>p.active!==false&&Number(p.stock||0)<=Number(p.minStock||0));
 $("#dash-cards").innerHTML=metric("Valor investido em compras",money(invested),"Histórico de compras")+metric("Valor atual do estoque",money(stockValue),"Custo médio cadastrado")+metric("Produtos cadastrados",ps.length,"Itens no catálogo")+metric("Vendas registradas",sales.size,"Pedidos e vendas");
 $("#low-stock").innerHTML=low.length?'<div class="simple-list">'+low.slice(0,8).map(p=>`<div><b>${esc(p.name)}</b><span>${Number(p.stock||0)} un. · mínimo ${Number(p.minStock||0)}</span></div>`).join("")+'</div>':'<p class="muted-text">Nenhum produto abaixo do mínimo.</p>';
 const recent=await getDocs(query(collection(db,"purchases"),orderBy("createdAt","desc"),limit(5)));
 $("#recent-purchases").innerHTML=recent.empty?'<p class="muted-text">Nenhuma compra registrada.</p>':'<div class="simple-list">'+recent.docs.map(d=>{const x=d.data();return `<div><b>${esc(x.supplierName||"Fornecedor")}</b><span>${money(x.total)} · ${dateBR(x.createdAt)}</span></div>`;}).join("")+'</div>';
 }catch(e){$("#dash-cards").innerHTML='<div class="panel">Não foi possível carregar os indicadores. Verifique as permissões do Firestore.</div>';}
}
async function productsPage(){
 content.innerHTML=head("Produtos e estoque","CATÁLOGO / INVENTÁRIO",'<button id="add-product" class="btn primary">＋ Novo produto</button>')+'<div class="panel"><div class="table-wrap"><table><thead><tr><th>Produto</th><th>SKU</th><th>Categoria</th><th>Custo unit.</th><th>Preço venda</th><th>Estoque</th><th>Mínimo</th><th>Status</th></tr></thead><tbody id="product-rows"><tr><td colspan="8">Carregando...</td></tr></tbody></table></div></div>';
 $("#add-product").onclick=addProduct;
 try{const ps=await getProducts();$("#product-rows").innerHTML=ps.length?ps.sort((a,b)=>(a.name||"").localeCompare(b.name||"")).map(p=>`<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.sku||"—")}</td><td>${esc(p.categoryName||"—")}</td><td>${money(p.unitCost)}</td><td>${money(p.salePrice)}</td><td>${Number(p.stock||0)}</td><td>${Number(p.minStock||0)}</td><td><span class="pill ${p.active===false?"muted":Number(p.stock||0)<=Number(p.minStock||0)?"warn":"ok"}">${p.active===false?"Inativo":Number(p.stock||0)<=Number(p.minStock||0)?"Estoque baixo":"Ativo"}</span></td></tr>`).join(""):'<tr><td colspan="8">Nenhum produto cadastrado.</td></tr>';}catch{$("#product-rows").innerHTML='<tr><td colspan="8">Erro ao consultar produtos. Verifique as regras do Firestore.</td></tr>';}
}
async function addProduct(){
 const name=prompt("Nome do produto:");if(!name?.trim())return;const sku=prompt("SKU/código interno:")||"",categoryName=prompt("Categoria:","Suplementos")||"Suplementos";
 const salePrice=Number(prompt("Preço de venda (ex.: 59.90):","0")),unitCost=Number(prompt("Custo unitário (ex.: 35.00):","0")),minStock=Number(prompt("Estoque mínimo para alerta:","5"));
 if([salePrice,unitCost,minStock].some(n=>!Number.isFinite(n)||n<0)){alert("Informe valores válidos.");return;}
 try{await addDoc(collection(db,"products"),{name:name.trim(),sku,categoryName,salePrice,unitCost,stock:0,minStock,active:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),createdBy:signedUser.uid});productsPage();}catch{alert("Não foi possível salvar. Verifique as regras do Firestore.");}
}
async function purchasesPage(){
 content.innerHTML=head("Compras e fornecedores","ENTRADAS / CUSTO DE AQUISIÇÃO",'<button id="new-purchase" class="btn primary">＋ Registrar compra</button>')+'<div class="panel"><div class="section-inline"><h3>Histórico de compras</h3><button id="new-supplier" class="btn secondary">＋ Fornecedor</button></div><div class="table-wrap"><table><thead><tr><th>Data</th><th>Fornecedor</th><th>Itens</th><th>Total</th><th>Situação</th><th>Ação</th></tr></thead><tbody id="purchase-rows"><tr><td colspan="6">Carregando...</td></tr></tbody></table></div></div><div class="panel"><h3>Fornecedores cadastrados</h3><div id="supplier-list">Carregando...</div></div>';
 $("#new-purchase").onclick=newPurchase;$("#new-supplier").onclick=newSupplier;
 try{const [s,sp]=await Promise.all([getDocs(query(collection(db,"purchases"),orderBy("createdAt","desc"),limit(100))),getSuppliers()]);
 $("#purchase-rows").innerHTML=s.empty?'<tr><td colspan="6">Nenhuma compra cadastrada.</td></tr>':s.docs.map(d=>{const x=d.data();return `<tr><td>${dateBR(x.createdAt)}</td><td>${esc(x.supplierName||"—")}</td><td>${(x.items||[]).length}</td><td><b>${money(x.total)}</b></td><td><span class="pill ${x.status==="recebida"?"ok":"warn"}">${esc(x.status||"pendente")}</span></td><td>${x.status==="recebida"?"—":`<button class="btn secondary receive-purchase" data-id="${d.id}">Confirmar recebimento</button>`}</td></tr>`;}).join("");
 $("#supplier-list").innerHTML=sp.length?'<div class="simple-list">'+sp.map(x=>`<div><b>${esc(x.name)}</b><span>${esc(x.phone||"Sem telefone")} · ${esc(x.email||"")}</span></div>`).join("")+'</div>':'<p class="muted-text">Cadastre seus fornecedores para associá-los às compras.</p>';
 }catch{$("#purchase-rows").innerHTML='<tr><td colspan="6">Erro ao consultar compras.</td></tr>';}
 content.querySelectorAll(".receive-purchase").forEach(b=>b.onclick=()=>receivePurchase(b.dataset.id));
}
async function receivePurchase(id){
 try{
  await runTransaction(db,async tx=>{
   const pr=doc(db,"purchases",id),snap=await tx.get(pr);if(!snap.exists())throw new Error("Compra não encontrada.");
   const purchase=snap.data();if(purchase.status==="recebida")throw new Error("Esta compra já foi recebida.");
   const items=purchase.items||[],refs=items.map(i=>doc(db,"products",i.productId)),snaps=[];for(const r of refs)snaps.push(await tx.get(r));
   if(snaps.some(x=>!x.exists()))throw new Error("Um produto desta compra não existe mais.");
   tx.update(pr,{status:"recebida",receivedAt:serverTimestamp(),receivedBy:signedUser.uid});
   items.forEach((it,i)=>{const old=snaps[i].data(),q=Number(old.stock||0),n=q+Number(it.quantity||0),cost=Number(it.landedUnitCost??it.unitCost??0),avg=n?((q*Number(old.unitCost||0))+(Number(it.quantity||0)*cost))/n:cost;tx.update(refs[i],{stock:n,unitCost:avg,updatedAt:serverTimestamp()});const mr=doc(collection(db,"stock_movements"));tx.set(mr,{type:"purchase",productId:it.productId,productName:it.productName,quantity:Number(it.quantity||0),unitCost:cost,purchaseId:id,createdAt:serverTimestamp(),createdBy:signedUser.uid});});
  });
  alert("Recebimento confirmado e estoque atualizado.");purchasesPage();
 }catch(e){alert("Não foi possível confirmar o recebimento: "+(e.message||"verifique as permissões."));}
}
async function newSupplier(){
 const name=prompt("Nome do fornecedor/empresa:");if(!name?.trim())return;const phone=prompt("Telefone/WhatsApp:")||"",email=prompt("E-mail:")||"",notes=prompt("Observações:")||"";
 try{await addDoc(collection(db,"suppliers"),{name:name.trim(),phone,email,notes,active:true,createdAt:serverTimestamp(),createdBy:signedUser.uid});purchasesPage();}catch{alert("Não foi possível cadastrar o fornecedor. Verifique as permissões.");}
}
async function newPurchase(){
 try{
 const [ps,ss]=await Promise.all([getProducts(),getSuppliers()]);if(!ps.length){alert("Cadastre pelo menos um produto antes de registrar compras.");return;}
 if(!ss.length){if(confirm("Ainda não há fornecedores. Deseja cadastrar um agora?"))await newSupplier();return;}
 const supplierChoice=prompt("Fornecedor (digite o número):\n"+ss.map((s,i)=>`${i+1}. ${s.name}`).join("\n"));if(supplierChoice===null)return;
 const supplier=ss[Number(supplierChoice)-1];if(!supplier){alert("Fornecedor inválido.");return;}
 const items=[];let more=true;
 while(more){const available=ps.filter(p=>!items.some(i=>i.productId===p.id));if(!available.length)break;const choice=prompt("Produto (digite o número):\n"+available.map((p,i)=>`${i+1}. ${p.name} (estoque: ${p.stock||0})`).join("\n"));if(choice===null)break;const p=available[Number(choice)-1];if(!p){alert("Produto inválido.");return;}
 const qty=Number(prompt("Quantidade comprada de "+p.name+":","1")),cost=Number(prompt("Custo unitário de "+p.name+":",String(p.unitCost||0)));if(!Number.isInteger(qty)||qty<=0||!Number.isFinite(cost)||cost<0){alert("Quantidade ou custo inválido.");return;}
 items.push({productId:p.id,productName:p.name,sku:p.sku||"",quantity:qty,unitCost:cost,lineTotal:qty*cost});more=confirm("Adicionar outro produto à mesma compra?");
 }
 if(!items.length)return;const freight=Number(prompt("Frete total da compra (R$):","0")||0),discount=Number(prompt("Desconto total (R$):","0")||0);if(!Number.isFinite(freight)||freight<0||!Number.isFinite(discount)||discount<0){alert("Frete/desconto inválido.");return;}
 const subtotal=items.reduce((a,x)=>a+x.lineTotal,0);if(discount>subtotal+freight){alert("O desconto não pode superar o subtotal somado ao frete.");return;}items.forEach(it=>it.landedUnitCost=(it.lineTotal+(freight-discount)*(it.lineTotal/subtotal))/it.quantity);const total=subtotal+freight-discount,status=confirm("A mercadoria já foi recebida?\nOK = recebida e atualiza estoque\nCancelar = pendente, sem alterar estoque")?"recebida":"pendente";
 const purchaseRef=doc(collection(db,"purchases"));
 await runTransaction(db,async tx=>{
  const refs=items.map(i=>doc(db,"products",i.productId)),snaps=[];for(const ref of refs)snaps.push(await tx.get(ref));
  if(snaps.some(s=>!s.exists()))throw new Error("Um produto não existe mais.");
  tx.set(purchaseRef,{supplierId:supplier.id,supplierName:supplier.name,items,subtotal,freight,discount,total,status,createdAt:serverTimestamp(),createdBy:signedUser.uid,receivedAt:status==="recebida"?serverTimestamp():null});
  if(status==="recebida")items.forEach((it,i)=>{const old=snaps[i].data(),oldQty=Number(old.stock||0),newQty=oldQty+it.quantity,allocatedExtra=(freight-discount)*(it.lineTotal/subtotal),landedUnitCost=(it.lineTotal+allocatedExtra)/it.quantity,oldCost=Number(old.unitCost||0),avg=newQty>0?((oldQty*oldCost)+(it.quantity*landedUnitCost))/newQty:landedUnitCost;it.landedUnitCost=landedUnitCost;tx.update(refs[i],{stock:newQty,unitCost:avg,updatedAt:serverTimestamp()});const movement=doc(collection(db,"stock_movements"));tx.set(movement,{type:"purchase",productId:it.productId,productName:it.productName,quantity:it.quantity,unitCost:landedUnitCost,purchaseId:purchaseRef.id,createdAt:serverTimestamp(),createdBy:signedUser.uid});});
 });
 alert("Compra registrada. "+(status==="recebida"?"Estoque atualizado.":"Estoque será atualizado quando receber a mercadoria."));purchasesPage();
 }catch(e){console.error(e);alert("Não foi possível registrar a compra: "+(e.message||"verifique as permissões do Firestore."));}
}
async function salesPage(){
 content.innerHTML=head("Vendas","SAÍDAS / BAIXA AUTOMÁTICA",'<button id="new-sale" class="btn primary">＋ Registrar venda</button>')+'<div class="panel"><p>O estoque é baixado somente quando a venda é confirmada. A baixa e o registro da movimentação são realizados na mesma transação.</p><div class="table-wrap"><table><thead><tr><th>Data</th><th>Venda/pedido</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Status</th></tr></thead><tbody id="sales-rows"><tr><td colspan="6">Carregando...</td></tr></tbody></table></div></div>';
 $("#new-sale").onclick=newSale;
 try{const s=await getDocs(query(collection(db,"sales"),orderBy("createdAt","desc"),limit(100)));$("#sales-rows").innerHTML=s.empty?'<tr><td colspan="6">Nenhuma venda registrada.</td></tr>':s.docs.map(d=>{const x=d.data();return `<tr><td>${dateBR(x.createdAt)}</td><td>${esc(x.orderNumber||d.id.slice(0,8))}</td><td>${esc(x.customerName||"Venda direta")}</td><td>${(x.items||[]).length}</td><td><b>${money(x.total)}</b></td><td><span class="pill ${["confirmed","confirmada","completed","paid"].includes(String(x.status||"").toLowerCase())?"ok":"warn"}">${esc(x.status||"Pedido legado")}</span></td></tr>`;}).join("");}catch{$("#sales-rows").innerHTML='<tr><td colspan="6">Não foi possível consultar vendas.</td></tr>';}
}
async function newSale(){
 try{const ps=(await getProducts()).filter(p=>p.active!==false&&Number(p.stock||0)>0);if(!ps.length){alert("Não há produtos disponíveis em estoque.");return;}
 const customerName=prompt("Nome do cliente (opcional):")||"Venda direta",items=[];let more=true;
 while(more){const available=ps.filter(p=>!items.some(i=>i.productId===p.id));if(!available.length)break;const choice=prompt("Produto (digite o número):\n"+available.map((p,i)=>`${i+1}. ${p.name} — ${p.stock} un. — ${money(p.salePrice)}`).join("\n"));if(choice===null)break;const p=available[Number(choice)-1];if(!p){alert("Produto inválido.");return;}const quantity=Number(prompt("Quantidade de "+p.name+":","1"));if(!Number.isInteger(quantity)||quantity<=0||quantity>Number(p.stock)){alert("Quantidade inválida ou maior que o estoque disponível.");return;}items.push({productId:p.id,productName:p.name,quantity,unitPrice:Number(p.salePrice||0),lineTotal:quantity*Number(p.salePrice||0)});more=confirm("Adicionar outro produto?");
 }
 if(!items.length)return;const total=items.reduce((a,x)=>a+x.lineTotal,0),saleRef=doc(collection(db,"sales"));
 await runTransaction(db,async tx=>{const refs=items.map(i=>doc(db,"products",i.productId)),snaps=[];for(const r of refs)snaps.push(await tx.get(r));if(snaps.some((s,i)=>!s.exists()||Number(s.data().stock||0)<items[i].quantity))throw new Error("Estoque insuficiente. Atualize a tela e tente novamente.");
 tx.set(saleRef,{customerName,items,total,status:"confirmed",createdAt:serverTimestamp(),createdBy:signedUser.uid});
 items.forEach((it,i)=>{tx.update(refs[i],{stock:Number(snaps[i].data().stock||0)-it.quantity,updatedAt:serverTimestamp()});const m=doc(collection(db,"stock_movements"));tx.set(m,{type:"sale",productId:it.productId,productName:it.productName,quantity:-it.quantity,unitPrice:it.unitPrice,saleId:saleRef.id,createdAt:serverTimestamp(),createdBy:signedUser.uid});});
 });
 alert("Venda registrada e estoque atualizado.");salesPage();
 }catch(e){console.error(e);alert("Não foi possível concluir a venda: "+(e.message||"verifique as permissões."));}
}
function customersPage(){content.innerHTML=head("Clientes","RELACIONAMENTO")+'<div class="panel"><p>Os clientes registrados nos pedidos e vendas permanecem preservados.</p></div>';}
function financePage(){content.innerHTML=head("Financeiro","CAIXA / CONTAS")+'<div class="panel"><p>O histórico de compras e vendas está disponível nos respectivos módulos. Este painel financeiro poderá consolidar contas a pagar e receber em uma etapa posterior.</p></div>';}
async function reportsPage(){
 content.innerHTML=head("Relatórios","ANÁLISE MENSAL",'<button id="export-report" class="btn secondary">Exportar CSV</button>')+'<div class="panel"><label class="field-label">Mês de referência <input id="report-month" type="month"></label><div id="report-content">Carregando...</div></div>';
 const now=new Date();$("#report-month").value=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
 let reportData=[];async function load(){const [p,b,s]=await Promise.all([getProducts(),getDocs(collection(db,"purchases")),getDocs(collection(db,"sales"))]);const [year,month]=$("#report-month").value.split("-").map(Number),inMonth=d=>{const v=d?.toDate?d.toDate():d?new Date(d):null;return v&&v.getFullYear()===year&&v.getMonth()+1===month;};const buys=b.docs.map(d=>({id:d.id,...d.data()})).filter(x=>inMonth(x.createdAt)),sold=s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>inMonth(x.createdAt));const spend=buys.reduce((a,x)=>a+Number(x.total||0),0),revenue=sold.filter(x=>["confirmed","confirmada","completed","paid"].includes(String(x.status||"").toLowerCase())).reduce((a,x)=>a+Number(x.total||0),0),stockValue=p.reduce((a,x)=>a+Number(x.stock||0)*Number(x.unitCost||0),0);reportData=[["Indicador","Valor"],["Compras no mês",spend],["Vendas no mês",revenue],["Valor atual do estoque",stockValue],["Quantidade de compras",buys.length],["Quantidade de vendas",sold.length]];
 $("#report-content").innerHTML='<div class="cards report-cards">'+metric("Compras no mês",money(spend),buys.length+" compras")+metric("Vendas no mês",money(revenue),sold.length+" vendas")+metric("Estoque atual",money(stockValue),"A custo médio")+metric("Saldo bruto do período",money(revenue-spend),"Vendas menos compras")+'</div><h3>Compras por fornecedor</h3><div class="simple-list">'+(Object.entries(buys.reduce((a,x)=>{a[x.supplierName||"Não informado"]=(a[x.supplierName||"Não informado"]||0)+Number(x.total||0);return a;},{})).map(([n,v])=>`<div><b>${esc(n)}</b><span>${money(v)}</span></div>`).join("")||'<p class="muted-text">Sem compras no período.</p>')+'</div><p class="muted-text">O saldo bruto é um comparativo gerencial, não representa lucro líquido.</p>';
 }
 $("#report-month").onchange=load;$("#export-report").onclick=()=>{const csv=reportData.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(";")).join("\n");const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="runvision-relatorio.csv";a.click();URL.revokeObjectURL(url);};await load();
}
function settingsPage(){content.innerHTML=head("Configurações","DADOS DA EMPRESA")+'<div class="panel"><p><b>RUNVISION</b><br>WhatsApp comercial: (92) 98627-5697<br>Entrega local e retirada.</p><p>Configurações originais preservadas.</p></div>';}
