import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteDoc,
  query, orderBy, limit, where, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $ = s => document.querySelector(s);
const money = n => Number(n || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateBR = v => v?.toDate ? v.toDate().toLocaleDateString("pt-BR") : (v ? new Date(v).toLocaleDateString("pt-BR") : "—");
const dateInput = () => new Date().toISOString().slice(0,10);
const C = {products:"inventory_products",suppliers:"inventory_suppliers",purchases:"inventory_purchases",sales:"inventory_sales",movements:"inventory_movements"};
let user = null, cache = {products:[],suppliers:[]}, modalAction = null, toastTimer;

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3200);}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function num(v){const n=Number(v);return Number.isFinite(n)?n:0;}
function pageHead(title,kicker,button=""){return `<div class="section-head"><div><p class="eyebrow">${kicker}</p><h2>${title}</h2></div>${button}</div>`;}
function metric(label,value,sub,icon){return `<article class="metric"><span>${label}</span><b class="metric-icon">${icon||"•"}</b><strong>${value}</strong><small>${sub||""}</small></article>`;}
function emptyRow(cols,msg){return `<tr><td colspan="${cols}" class="empty">${msg}</td></tr>`;}
function coll(name){return collection(db,C[name]);}
async function loadProducts(){const s=await getDocs(query(coll("products"),orderBy("name")));cache.products=s.docs.map(d=>({id:d.id,...d.data()}));return cache.products;}
async function loadSuppliers(){const s=await getDocs(query(coll("suppliers"),orderBy("name")));cache.suppliers=s.docs.map(d=>({id:d.id,...d.data()}));return cache.suppliers;}
function openModal(title,kicker,body,onSave,submit="Salvar"){ $("#modal-title").textContent=title;$("#modal-kicker").textContent=kicker;$("#modal-body").innerHTML=body;$("#modal-submit").textContent=submit;modalAction=onSave;$("#modal").showModal();}
function closeModal(){$("#modal").close();modalAction=null;}
$("#modal-close").onclick=closeModal;$("#modal-cancel").onclick=closeModal;
$("#modal-form").addEventListener("submit",async e=>{e.preventDefault();if(!modalAction)return;const b=$("#modal-submit");b.disabled=true;b.textContent="Salvando...";try{await modalAction(new FormData(e.currentTarget));closeModal();}catch(err){console.error(err);toast(err.message||"Não foi possível salvar.");}finally{b.disabled=false;b.textContent="Salvar";}});
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();$("#login-error").textContent="";try{await signInWithEmailAndPassword(auth,$("#email").value.trim(),$("#password").value);}catch(err){$("#login-error").textContent=authError(err.code);}});
$("#logout").onclick=()=>signOut(auth);
function authError(code){return({"auth/invalid-credential":"E-mail ou senha incorretos.","auth/too-many-requests":"Muitas tentativas. Aguarde e tente novamente.","auth/network-request-failed":"Falha de conexão. Verifique sua internet."})[code]||"Não foi possível entrar. Verifique o Firebase.";}
onAuthStateChanged(auth,async u=>{
 user=u;if(!u){$("#login-screen").classList.remove("hidden");$("#app").classList.add("hidden");return;}
 try{const p=await getDoc(doc(db,"users",u.uid));const d=p.exists()?p.data():{};if(d.role!=="admin"||d.active!==true)throw new Error("Usuário sem autorização de administrador em users/{UID}.");}
 catch(err){await signOut(auth);$("#login-error").textContent=err.message||"Não foi possível validar o administrador.";return;}
 $("#login-screen").classList.add("hidden");$("#app").classList.remove("hidden");$("#user-email").textContent=u.email||"Administrador";navigate("dashboard");
});
const pages={dashboard:["Painel geral",dashboard],products:["Produtos e estoque",productsPage],purchases:["Compras",purchasesPage],sales:["Vendas / saídas",salesPage],suppliers:["Fornecedores",suppliersPage],movements:["Movimentações",movementsPage],reports:["Relatórios",reportsPage]};
function navigate(key){const [title,fn]=pages[key]||pages.dashboard;$("#page-title").textContent=title;document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===key));fn();}
$("#nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)navigate(b.dataset.page);});
$("#refresh").onclick=()=>{const key=document.querySelector(".nav-item.active")?.dataset.page||"dashboard";navigate(key);toast("Painel atualizado.");};

async function dashboard(){
 $("#page-content").innerHTML=pageHead("Resumo da operação","VISÃO FINANCEIRA E ESTOQUE")+'<div class="cards" id="dash-metrics"><div class="panel">Carregando indicadores...</div></div><div class="grid-two"><div class="panel"><h3>Produtos que precisam de reposição</h3><div id="dash-low" class="list"></div></div><div class="panel"><h3>Compras mais recentes</h3><div id="dash-recent" class="list"></div></div></div><div class="panel"><h3>Acesso rápido</h3><div class="toolbar"><button class="btn primary" data-go="purchases">＋ Registrar compra</button><button class="btn secondary" data-go="sales">＋ Registrar venda</button><button class="btn secondary" data-go="products">Cadastrar produto</button></div></div>';
 $("#page-content").querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>navigate(b.dataset.go));
 try{
  const [ps,bs,ss]=await Promise.all([loadProducts(),getDocs(coll("purchases")),getDocs(coll("sales"))]);
  const received=bs.docs.map(d=>d.data()).filter(x=>x.status==="received");
  const invested=received.reduce((a,x)=>a+num(x.total),0),stockValue=ps.reduce((a,p)=>a+num(p.stock)*num(p.unitCost),0),low=ps.filter(p=>p.active!==false&&num(p.stock)<=num(p.minStock));
  $("#dash-metrics").innerHTML=metric("Total comprado",money(invested),"Compras recebidas","＄")+metric("Valor em estoque",money(stockValue),"Pelo custo médio","▣")+metric("Produtos cadastrados",ps.length,"Itens ativos no catálogo","◫")+metric("Vendas registradas",ss.size,"Histórico de saídas","↗");
  $("#dash-low").innerHTML=low.length?low.slice(0,8).map(p=>`<div class="list-row"><b>${esc(p.name)}</b><span>${num(p.stock)} un. / mínimo ${num(p.minStock)}</span></div>`).join(""):'<div class="empty">Nenhum produto abaixo do estoque mínimo.</div>';
  const recent=await getDocs(query(coll("purchases"),orderBy("createdAt","desc"),limit(5)));
  $("#dash-recent").innerHTML=recent.empty?'<div class="empty">Nenhuma compra registrada.</div>':recent.docs.map(d=>{const x=d.data();return `<div class="list-row"><b>${esc(x.supplierName)}</b><span>${money(x.total)} · ${dateBR(x.createdAt)}</span></div>`;}).join("");
 }catch(e){$("#dash-metrics").innerHTML='<div class="panel">Erro ao consultar o Firestore. Confira as regras das coleções inventory_*.</div>';console.error(e);}
}

async function productsPage(){
 $("#page-content").innerHTML=pageHead("Produtos e estoque","CATÁLOGO / INVENTÁRIO",'<button id="add-product" class="btn primary">＋ Novo produto</button>')+'<div class="panel"><div class="toolbar"><input id="product-search" placeholder="Buscar produto ou SKU"><select id="product-filter"><option value="all">Todos</option><option value="low">Estoque baixo</option><option value="active">Ativos</option></select></div><div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Produto</th><th>SKU</th><th>Categoria</th><th>Custo médio</th><th>Preço venda</th><th>Estoque</th><th>Mínimo</th><th>Status</th><th>Ação</th></tr></thead><tbody id="product-rows"></tbody></table></div></div>';
 $("#add-product").onclick=()=>productModal();$("#product-search").oninput=renderProducts;$("#product-filter").onchange=renderProducts;
 await loadProducts();renderProducts();
}
function renderProducts(){
 const q=$("#product-search").value.toLowerCase(),f=$("#product-filter").value;
 const rows=cache.products.filter(p=>(p.name||"").toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q)).filter(p=>f==="all"||(f==="low"?num(p.stock)<=num(p.minStock):p.active!==false));
 $("#product-rows").innerHTML=rows.length?rows.map(p=>`<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.sku||"—")}</td><td>${esc(p.category||"—")}</td><td>${money(p.unitCost)}</td><td>${money(p.salePrice)}</td><td><b>${num(p.stock)}</b></td><td>${num(p.minStock)}</td><td><span class="pill ${p.active===false?"muted":num(p.stock)<=num(p.minStock)?"warn":"ok"}">${p.active===false?"Inativo":num(p.stock)<=num(p.minStock)?"Repor":"Normal"}</span></td><td><button class="tiny-btn edit-product" data-id="${p.id}">Editar</button></td></tr>`).join(""):emptyRow(9,"Nenhum produto encontrado.");
 document.querySelectorAll(".edit-product").forEach(b=>b.onclick=()=>productModal(cache.products.find(p=>p.id===b.dataset.id)));
}
function productModal(p=null){
 openModal(p?"Editar produto":"Novo produto","CADASTRO DE PRODUTO",`<div class="form-grid">
 <label class="field full-width">Nome do produto<input name="name" required maxlength="100" value="${esc(p?.name||"")}"></label>
 <label class="field">SKU / código<input name="sku" value="${esc(p?.sku||"")}"></label>
 <label class="field">Categoria<input name="category" value="${esc(p?.category||"Suplementos")}"></label>
 <label class="field">Custo unitário atual (R$)<input name="unitCost" type="number" min="0" step="0.01" required value="${num(p?.unitCost)}"></label>
 <label class="field">Preço de venda (R$)<input name="salePrice" type="number" min="0" step="0.01" required value="${num(p?.salePrice)}"></label>
 <label class="field">Estoque mínimo<input name="minStock" type="number" min="0" step="1" required value="${num(p?.minStock)}"></label>
 <label class="field">Estoque inicial (somente cadastro)<input name="initialStock" type="number" min="0" step="1" value="${p?"0": "0"}" ${p?"disabled":""}></label>
 <label class="field">Produto ativo<select name="active"><option value="true" ${p?.active!==false?"selected":""}>Sim</option><option value="false" ${p?.active===false?"selected":""}>Não</option></select></label>
 </div><p class="muted-text">${p?"O saldo de estoque não é alterado por esta edição. Use compras e vendas para movimentar o saldo.":"O estoque inicial será registrado como ajuste de abertura no histórico."}</p>`,async fd=>{
 const data={name:String(fd.get("name")).trim(),sku:String(fd.get("sku")||"").trim(),category:String(fd.get("category")||"").trim(),unitCost:num(fd.get("unitCost")),salePrice:num(fd.get("salePrice")),minStock:num(fd.get("minStock")),active:fd.get("active")==="true",updatedAt:serverTimestamp()};
 if(!data.name)throw new Error("Informe o nome do produto.");
 if(p){await updateDoc(doc(db,C.products,p.id),data);}else{
  const initial=Math.floor(num(fd.get("initialStock")));const ref=await addDoc(coll("products"),{...data,stock:initial,createdAt:serverTimestamp(),createdBy:user.uid});
  if(initial>0)await addDoc(coll("movements"),{type:"opening",productId:ref.id,productName:data.name,quantity:initial,note:"Estoque inicial",createdAt:serverTimestamp(),createdBy:user.uid});
 }
 toast(p?"Produto atualizado.":"Produto cadastrado.");await productsPage();
 });
}

async function suppliersPage(){
 $("#page-content").innerHTML=pageHead("Fornecedores","CADASTRO E HISTÓRICO",'<button id="add-supplier" class="btn primary">＋ Novo fornecedor</button>')+'<div class="panel"><div class="table-wrap"><table><thead><tr><th>Fornecedor</th><th>Contato</th><th>E-mail</th><th>Compras registradas</th><th>Total comprado</th><th>Ação</th></tr></thead><tbody id="supplier-rows"></tbody></table></div></div>';
 $("#add-supplier").onclick=()=>supplierModal();const [ss,bs]=await Promise.all([loadSuppliers(),getDocs(coll("purchases"))]);
 $("#supplier-rows").innerHTML=ss.length?ss.map(s=>{const buys=bs.docs.map(d=>d.data()).filter(b=>b.supplierId===s.id),total=buys.filter(b=>b.status==="received").reduce((a,b)=>a+num(b.total),0);return `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.phone||"—")}</td><td>${esc(s.email||"—")}</td><td>${buys.length}</td><td>${money(total)}</td><td><button class="tiny-btn edit-supplier" data-id="${s.id}">Editar</button></td></tr>`;}).join(""):emptyRow(6,"Nenhum fornecedor cadastrado.");
 document.querySelectorAll(".edit-supplier").forEach(b=>b.onclick=()=>supplierModal(cache.suppliers.find(s=>s.id===b.dataset.id)));
}
function supplierModal(s=null){
 openModal(s?"Editar fornecedor":"Novo fornecedor","FORNECEDORES",`<div class="form-grid">
 <label class="field full-width">Nome / empresa<input name="name" required value="${esc(s?.name||"")}"></label>
 <label class="field">Telefone / WhatsApp<input name="phone" value="${esc(s?.phone||"")}"></label>
 <label class="field">E-mail<input name="email" type="email" value="${esc(s?.email||"")}"></label>
 <label class="field full-width">Observações<textarea name="notes" rows="3">${esc(s?.notes||"")}</textarea></label>
 </div>`,async fd=>{const data={name:String(fd.get("name")).trim(),phone:String(fd.get("phone")||"").trim(),email:String(fd.get("email")||"").trim(),notes:String(fd.get("notes")||"").trim(),updatedAt:serverTimestamp()};if(!data.name)throw new Error("Informe o nome do fornecedor.");if(s)await updateDoc(doc(db,C.suppliers,s.id),data);else await addDoc(coll("suppliers"),{...data,active:true,createdAt:serverTimestamp(),createdBy:user.uid});toast("Fornecedor salvo.");await suppliersPage();});
}

async function purchasesPage(){
 $("#page-content").innerHTML=pageHead("Compras","ENTRADAS / FORNECEDORES",'<button id="add-purchase" class="btn primary">＋ Registrar compra</button>')+'<div class="panel"><div class="toolbar"><input id="purchase-search" placeholder="Buscar fornecedor"><select id="purchase-status"><option value="all">Todos os status</option><option value="received">Recebidas</option><option value="pending">Pendentes</option></select></div><div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Data</th><th>Fornecedor</th><th>Itens</th><th>Subtotal</th><th>Frete</th><th>Total</th><th>Status</th><th>Ação</th></tr></thead><tbody id="purchase-rows"></tbody></table></div></div>';
 $("#add-purchase").onclick=newPurchase;const snap=await getDocs(query(coll("purchases"),orderBy("createdAt","desc"),limit(200)));const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
 const render=()=>{const q=$("#purchase-search").value.toLowerCase(),st=$("#purchase-status").value;const list=rows.filter(x=>(x.supplierName||"").toLowerCase().includes(q)).filter(x=>st==="all"||x.status===st);$("#purchase-rows").innerHTML=list.length?list.map(x=>`<tr><td>${dateBR(x.createdAt)}</td><td><b>${esc(x.supplierName)}</b></td><td>${(x.items||[]).length}</td><td>${money(x.subtotal)}</td><td>${money(x.freight)}</td><td><b>${money(x.total)}</b></td><td><span class="pill ${x.status==="received"?"ok":"warn"}">${x.status==="received"?"Recebida":"Pendente"}</span></td><td>${x.status==="pending"?`<button class="tiny-btn receive-purchase" data-id="${x.id}">Receber</button>`:"—"}</td></tr>`).join(""):emptyRow(8,"Nenhuma compra encontrada.");document.querySelectorAll(".receive-purchase").forEach(b=>b.onclick=()=>receivePurchase(b.dataset.id));};
 $("#purchase-search").oninput=render;$("#purchase-status").onchange=render;render();
}
async function newPurchase(){
 const [ps,ss]=await Promise.all([loadProducts(),loadSuppliers()]);if(!ps.length)throw toast("Cadastre produtos antes de registrar compras.");if(!ss.length)throw toast("Cadastre um fornecedor antes de registrar compras.");
 let lines=[{productId:"",quantity:1,unitCost:0}];
 const renderLines=()=>$("#purchase-lines").innerHTML=lines.map((x,i)=>`<div class="item-row"><select data-i="${i}" class="line-product"><option value="">Produto...</option>${ps.map(p=>`<option value="${p.id}" ${p.id===x.productId?"selected":""}>${esc(p.name)} (saldo ${num(p.stock)})</option>`).join("")}</select><input data-i="${i}" class="line-qty" type="number" min="1" step="1" value="${x.quantity}" placeholder="Qtd"><input data-i="${i}" class="line-cost" type="number" min="0" step="0.01" value="${x.unitCost}" placeholder="Custo unit."><button type="button" class="tiny-btn remove-line" data-i="${i}">×</button></div>`).join("");
 openModal("Registrar compra","ENTRADA DE MERCADORIA",`<div class="form-grid"><label class="field full-width">Fornecedor<select name="supplierId" required><option value="">Selecione...</option>${ss.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label><label class="field">Data da compra<input name="purchaseDate" type="date" value="${dateInput()}" required></label><label class="field">Forma de pagamento<select name="paymentMethod"><option>Pix</option><option>Cartão</option><option>Boleto</option><option>Dinheiro</option><option>Transferência</option><option>Outro</option></select></label></div><div class="item-builder"><b>Produtos da compra</b><div id="purchase-lines"></div><button type="button" class="btn secondary" id="add-line">＋ Adicionar produto</button></div><div class="form-grid"><label class="field">Frete total (R$)<input name="freight" type="number" min="0" step="0.01" value="0"></label><label class="field">Desconto total (R$)<input name="discount" type="number" min="0" step="0.01" value="0"></label><label class="field full-width">Observações<input name="notes"></label></div><label class="field">Recebimento<select name="status"><option value="received">Mercadoria já recebida</option><option value="pending">Aguardando recebimento</option></select></label><div id="purchase-total" class="totals"></div>`,async fd=>{
 const items=lines.map(l=>({...l}));if(!items.length||items.some(i=>!i.productId||!Number.isInteger(num(i.quantity))||num(i.quantity)<=0||num(i.unitCost)<0))throw new Error("Confira os produtos, quantidades e custos.");
 if(new Set(items.map(i=>i.productId)).size!==items.length)throw new Error("Cada produto deve aparecer uma única vez na compra.");
 const subtotal=items.reduce((a,i)=>a+num(i.quantity)*num(i.unitCost),0),freight=num(fd.get("freight")),discount=num(fd.get("discount"));if(discount>subtotal+freight)throw new Error("O desconto não pode superar o subtotal mais o frete.");
 const total=subtotal+freight-discount;const supplier=ss.find(s=>s.id===fd.get("supplierId"));if(!supplier)throw new Error("Selecione um fornecedor.");
 const landed=items.map(i=>({...i,productName:ps.find(p=>p.id===i.productId).name,unitCost:num(i.unitCost),quantity:num(i.quantity),landedUnitCost:(num(i.quantity)*num(i.unitCost)+(freight-discount)*(num(i.quantity)*num(i.unitCost)/subtotal))/num(i.quantity)}));
 const status=fd.get("status");const purchaseRef=doc(coll("purchases"));
 await runTransaction(db,async tx=>{
  const refs=landed.map(i=>doc(db,C.products,i.productId)),snaps=[];for(const r of refs)snaps.push(await tx.get(r));if(snaps.some(s=>!s.exists()))throw new Error("Um produto não existe mais.");
  tx.set(purchaseRef,{supplierId:supplier.id,supplierName:supplier.name,items:landed,subtotal,freight,discount,total,status,paymentMethod:fd.get("paymentMethod"),purchaseDate:fd.get("purchaseDate"),notes:fd.get("notes"),createdAt:serverTimestamp(),createdBy:user.uid,receivedAt:status==="received"?serverTimestamp():null});
  if(status==="received")landed.forEach((it,i)=>{const old=snaps[i].data(),oldQty=num(old.stock),newQty=oldQty+it.quantity,avg=newQty?((oldQty*num(old.unitCost))+(it.quantity*it.landedUnitCost))/newQty:it.landedUnitCost;tx.update(refs[i],{stock:newQty,unitCost:avg,updatedAt:serverTimestamp()});const m=doc(coll("movements"));tx.set(m,{type:"purchase",productId:it.productId,productName:it.productName,quantity:it.quantity,unitCost:it.landedUnitCost,purchaseId:purchaseRef.id,createdAt:serverTimestamp(),createdBy:user.uid});});
 });
 toast(status==="received"?"Compra salva e estoque atualizado.":"Compra pendente registrada.");await purchasesPage();
 });
 const updateTotals=()=>{const subtotal=lines.reduce((a,l)=>a+num(l.quantity)*num(l.unitCost),0),freight=num($("#modal-body [name=freight]")?.value),discount=num($("#modal-body [name=discount]")?.value);$("#purchase-total").innerHTML=`<div><span>Subtotal</span><b>${money(subtotal)}</b></div><div><span>Frete - desconto</span><b>${money(freight-discount)}</b></div><div><strong>Total da compra</strong><strong>${money(subtotal+freight-discount)}</strong></div>`;};
 renderLines();updateTotals();
 $("#add-line").onclick=()=>{lines.push({productId:"",quantity:1,unitCost:0});renderLines();updateTotals();};
 $("#purchase-lines").addEventListener("change",e=>{const i=Number(e.target.dataset.i);if(e.target.classList.contains("line-product")){lines[i].productId=e.target.value;const p=ps.find(p=>p.id===e.target.value);if(p)lines[i].unitCost=num(p.unitCost);}if(e.target.classList.contains("line-qty"))lines[i].quantity=num(e.target.value);if(e.target.classList.contains("line-cost"))lines[i].unitCost=num(e.target.value);renderLines();updateTotals();});
 $("#purchase-lines").addEventListener("input",e=>{const i=Number(e.target.dataset.i);if(e.target.classList.contains("line-qty"))lines[i].quantity=num(e.target.value);if(e.target.classList.contains("line-cost"))lines[i].unitCost=num(e.target.value);updateTotals();});
 $("#purchase-lines").addEventListener("click",e=>{const b=e.target.closest(".remove-line");if(b){lines.splice(Number(b.dataset.i),1);renderLines();updateTotals();}});
 $("#modal-body [name=freight]").oninput=updateTotals;$("#modal-body [name=discount]").oninput=updateTotals;
}
async function receivePurchase(id){
 await runTransaction(db,async tx=>{
  const ref=doc(db,C.purchases,id),snap=await tx.get(ref);if(!snap.exists())throw new Error("Compra não encontrada.");const purchase=snap.data();if(purchase.status==="received")throw new Error("Compra já recebida.");
  const items=purchase.items||[],refs=items.map(i=>doc(db,C.products,i.productId)),snaps=[];for(const r of refs)snaps.push(await tx.get(r));if(snaps.some(s=>!s.exists()))throw new Error("Produto da compra não encontrado.");
  tx.update(ref,{status:"received",receivedAt:serverTimestamp(),receivedBy:user.uid});
  items.forEach((it,i)=>{const old=snaps[i].data(),q=num(old.stock),n=q+num(it.quantity),cost=num(it.landedUnitCost??it.unitCost),avg=n?((q*num(old.unitCost))+(num(it.quantity)*cost))/n:cost;tx.update(refs[i],{stock:n,unitCost:avg,updatedAt:serverTimestamp()});const m=doc(coll("movements"));tx.set(m,{type:"purchase",productId:it.productId,productName:it.productName,quantity:num(it.quantity),unitCost:cost,purchaseId:id,createdAt:serverTimestamp(),createdBy:user.uid});});
 });
 toast("Recebimento confirmado; estoque atualizado.");await purchasesPage();
}

async function salesPage(){
 $("#page-content").innerHTML=pageHead("Vendas e saídas","BAIXA AUTOMÁTICA DO ESTOQUE",'<button id="add-sale" class="btn primary">＋ Registrar venda</button>')+'<div class="panel"><p>Ao confirmar uma venda, o sistema verifica o saldo disponível e baixa os itens em uma transação. O histórico da saída fica registrado em movimentações.</p><div class="table-wrap"><table><thead><tr><th>Data</th><th>Cliente</th><th>Produtos</th><th>Total</th><th>Status</th></tr></thead><tbody id="sales-rows"></tbody></table></div></div>';
 $("#add-sale").onclick=newSale;const s=await getDocs(query(coll("sales"),orderBy("createdAt","desc"),limit(200)));
 $("#sales-rows").innerHTML=s.empty?emptyRow(5,"Nenhuma venda registrada."):s.docs.map(d=>{const x=d.data();return `<tr><td>${dateBR(x.createdAt)}</td><td><b>${esc(x.customerName||"Venda direta")}</b></td><td>${(x.items||[]).map(i=>esc(i.productName)+" × "+i.quantity).join("<br>")}</td><td><b>${money(x.total)}</b></td><td><span class="pill ok">Confirmada</span></td></tr>`;}).join("");
}
async function newSale(){
 const ps=(await loadProducts()).filter(p=>p.active!==false&&num(p.stock)>0);if(!ps.length)throw toast("Não há produtos disponíveis em estoque.");
 let lines=[{productId:"",quantity:1}];
 openModal("Registrar venda","SAÍDA DE MERCADORIA",`<label class="field">Cliente (opcional)<input name="customerName" placeholder="Venda direta"></label><div class="item-builder"><b>Produtos vendidos</b><div id="sale-lines"></div><button type="button" class="btn secondary" id="add-sale-line">＋ Adicionar produto</button></div><div id="sale-total" class="totals"></div>`,async fd=>{
 const items=lines.map(l=>({...l}));if(!items.length||items.some(i=>!i.productId||!Number.isInteger(num(i.quantity))||num(i.quantity)<=0))throw new Error("Informe os produtos e quantidades.");
 if(new Set(items.map(i=>i.productId)).size!==items.length)throw new Error("Cada produto deve aparecer uma única vez na venda.");
 const saleRef=doc(coll("sales")),refs=items.map(i=>doc(db,C.products,i.productId));const total=items.reduce((a,i)=>a+num(i.quantity)*num(ps.find(p=>p.id===i.productId)?.salePrice),0);
 await runTransaction(db,async tx=>{const snaps=[];for(const r of refs)snaps.push(await tx.get(r));if(snaps.some((s,i)=>!s.exists()||num(s.data().stock)<num(items[i].quantity)))throw new Error("Estoque insuficiente. Atualize a tela e tente novamente.");
 const sold=items.map(i=>({...i,productName:ps.find(p=>p.id===i.productId).name,unitPrice:num(ps.find(p=>p.id===i.productId).salePrice)}));
 tx.set(saleRef,{customerName:String(fd.get("customerName")||"Venda direta").trim(),items:sold,total,status:"confirmed",createdAt:serverTimestamp(),createdBy:user.uid});
 sold.forEach((it,i)=>{tx.update(refs[i],{stock:num(snaps[i].data().stock)-num(it.quantity),updatedAt:serverTimestamp()});const m=doc(coll("movements"));tx.set(m,{type:"sale",productId:it.productId,productName:it.productName,quantity:-num(it.quantity),unitPrice:it.unitPrice,saleId:saleRef.id,createdAt:serverTimestamp(),createdBy:user.uid});});
 });
 toast("Venda registrada e estoque baixado.");await salesPage();
 });
 const render=()=>{$("#sale-lines").innerHTML=lines.map((l,i)=>`<div class="item-row"><select class="sale-product" data-i="${i}"><option value="">Produto...</option>${ps.map(p=>`<option value="${p.id}" ${p.id===l.productId?"selected":""}>${esc(p.name)} · ${p.stock} un. · ${money(p.salePrice)}</option>`).join("")}</select><input class="sale-qty" data-i="${i}" type="number" min="1" step="1" value="${l.quantity}"><span class="muted-text">${l.productId?money(num(ps.find(p=>p.id===l.productId).salePrice)*l.quantity):"—"}</span><button type="button" class="tiny-btn remove-sale-line" data-i="${i}">×</button></div>`).join("");$("#sale-total").innerHTML=`<div><strong>Total da venda</strong><strong>${money(lines.reduce((a,l)=>a+num(l.quantity)*num(ps.find(p=>p.id===l.productId)?.salePrice),0))}</strong></div>`;};
 render();$("#add-sale-line").onclick=()=>{lines.push({productId:"",quantity:1});render();};
 $("#sale-lines").addEventListener("change",e=>{const i=Number(e.target.dataset.i);if(e.target.classList.contains("sale-product"))lines[i].productId=e.target.value;if(e.target.classList.contains("sale-qty"))lines[i].quantity=num(e.target.value);render();});
 $("#sale-lines").addEventListener("input",e=>{if(e.target.classList.contains("sale-qty")){lines[Number(e.target.dataset.i)].quantity=num(e.target.value);render();}});
 $("#sale-lines").addEventListener("click",e=>{const b=e.target.closest(".remove-sale-line");if(b){lines.splice(Number(b.dataset.i),1);render();}});
}

async function movementsPage(){
 $("#page-content").innerHTML=pageHead("Movimentações","RASTREABILIDADE DO ESTOQUE")+'<div class="panel"><div class="toolbar"><select id="movement-filter"><option value="all">Todas as movimentações</option><option value="purchase">Entradas de compras</option><option value="sale">Saídas por vendas</option><option value="opening">Estoque inicial</option></select></div><div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Data</th><th>Tipo</th><th>Produto</th><th>Quantidade</th><th>Custo / preço</th><th>Referência</th></tr></thead><tbody id="movement-rows"></tbody></table></div></div>';
 const s=await getDocs(query(coll("movements"),orderBy("createdAt","desc"),limit(300))),rows=s.docs.map(d=>({id:d.id,...d.data()}));
 const render=()=>{const f=$("#movement-filter").value,list=rows.filter(x=>f==="all"||x.type===f);$("#movement-rows").innerHTML=list.length?list.map(x=>`<tr><td>${dateBR(x.createdAt)}</td><td><span class="pill ${x.type==="sale"?"warn":"ok"}">${x.type==="sale"?"Venda":x.type==="purchase"?"Compra":"Abertura"}</span></td><td><b>${esc(x.productName)}</b></td><td>${num(x.quantity)>0?"+":""}${num(x.quantity)}</td><td>${money(x.unitCost??x.unitPrice)}</td><td>${esc(x.purchaseId||x.saleId||x.note||"—")}</td></tr>`).join(""):emptyRow(6,"Nenhuma movimentação.");};$("#movement-filter").onchange=render;render();
}
async function reportsPage(){
 $("#page-content").innerHTML=pageHead("Relatórios","ACOMPANHAMENTO MENSAL",'<button id="export-csv" class="btn secondary">Exportar CSV</button>')+'<div class="panel"><div class="toolbar"><label class="field">Mês de referência<input id="report-month" type="month" value="'+new Date().toISOString().slice(0,7)+'"></label></div><div id="report-results">Carregando...</div></div>';
 let csvRows=[];async function load(){
 const [ps,b,s]=await Promise.all([loadProducts(),getDocs(coll("purchases")),getDocs(coll("sales"))]),[year,month]=$("#report-month").value.split("-").map(Number);
 const inMonth=x=>{const d=x?.toDate?x.toDate():x?new Date(x):null;return d&&d.getFullYear()===year&&d.getMonth()+1===month;};
 const buys=b.docs.map(d=>d.data()).filter(x=>x.status==="received"&&inMonth(x.createdAt)),sales=s.docs.map(d=>d.data()).filter(x=>inMonth(x.createdAt));
 const spend=buys.reduce((a,x)=>a+num(x.total),0),revenue=sales.reduce((a,x)=>a+num(x.total),0),stock=ps.reduce((a,x)=>a+num(x.stock)*num(x.unitCost),0),low=ps.filter(x=>num(x.stock)<=num(x.minStock)).length;
 const bySupplier={};buys.forEach(x=>bySupplier[x.supplierName||"Não informado"]=(bySupplier[x.supplierName||"Não informado"]||0)+num(x.total));
 csvRows=[["Indicador","Valor"],["Compras recebidas",spend],["Vendas registradas",revenue],["Valor atual do estoque",stock],["Produtos abaixo do mínimo",low],["Quantidade de compras",buys.length],["Quantidade de vendas",sales.length],[""],["Fornecedor","Total comprado"],...Object.entries(bySupplier)];
 $("#report-results").innerHTML='<div class="cards" style="margin:16px 0">'+metric("Compras recebidas",money(spend),buys.length+" compras")+metric("Vendas",money(revenue),sales.length+" vendas")+metric("Valor em estoque",money(stock),"A custo médio")+metric("Estoque baixo",low,"Produtos para repor")+'</div><h3>Compras por fornecedor</h3><div class="list">'+(Object.entries(bySupplier).map(([n,v])=>`<div class="list-row"><b>${esc(n)}</b><span>${money(v)}</span></div>`).join("")||'<div class="empty">Sem compras recebidas no período.</div>')+'</div><p class="muted-text">O valor de vendas é faturamento registrado, não lucro líquido. O total comprado considera compras recebidas.</p>';
 }
 $("#report-month").onchange=load;$("#export-csv").onclick=()=>{const csv=csvRows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n"),blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="RUNVISION-relatorio-"+$("#report-month").value+".csv";a.click();URL.revokeObjectURL(url);};await load();
}
