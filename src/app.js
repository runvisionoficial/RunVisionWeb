import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection, getDocs, query, orderBy, limit,
  addDoc, serverTimestamp, doc, getDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $ = s => document.querySelector(s);
const money = n => Number(n || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const loginScreen=$("#login-screen"), app=$("#app"), content=$("#page-content");
let signedUser=null, adminAllowed=false;

$("#login-form").addEventListener("submit", async e=>{
  e.preventDefault();
  $("#login-error").textContent="";
  try {
    await signInWithEmailAndPassword(auth,$("#email").value.trim(),$("#password").value);
  } catch(err) { $("#login-error").textContent=authMessage(err.code); }
});
$("#logout").onclick=()=>signOut(auth);

onAuthStateChanged(auth, async user=>{
  signedUser=user;
  if(!user){
    loginScreen.classList.remove("hidden"); app.classList.add("hidden");
    return;
  }
  try {
    const profile=await getDoc(doc(db,"users",user.uid));
    adminAllowed=profile.exists() && profile.data().role==="admin" && profile.data().active===true;
  } catch { adminAllowed=false; }
  if(!adminAllowed){
    await signOut(auth);
    $("#login-error").textContent="Usuário autenticado, mas ainda não autorizado como administrador. Crie o documento users/{UID} conforme o README.";
    return;
  }
  loginScreen.classList.add("hidden"); app.classList.remove("hidden");
  $("#user-email").textContent=user.email||"Administrador";
  openPage("dashboard");
});

function authMessage(code){
 return ({
  "auth/invalid-credential":"E-mail ou senha incorretos.",
  "auth/too-many-requests":"Muitas tentativas. Aguarde e tente novamente.",
  "auth/network-request-failed":"Falha de conexão. Verifique sua internet."
 })[code]||"Não foi possível entrar. Verifique a configuração do Firebase.";
}
const pages={
 dashboard:["Visão geral",dashboard], products:["Produtos e estoque",products],
 purchases:["Compras",purchases], sales:["Vendas e pedidos",sales],
 customers:["Clientes",customers], finance:["Financeiro",finance],
 reports:["Relatórios",reports], settings:["Configurações",settings]
};
$("#nav").addEventListener("click",e=>{
 const b=e.target.closest("[data-page]"); if(b)openPage(b.dataset.page);
});
function openPage(k){
 const [t,fn]=pages[k]||pages.dashboard; $("#page-title").textContent=t;
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===k));
 fn();
}
function head(title,kicker,action=""){return `<div class="section-head"><div><p class="eyebrow">${kicker}</p><h2>${title}</h2></div>${action}</div>`;}
async function count(c){const s=await getDocs(collection(db,c));return s.size;}
async function dashboard(){
 content.innerHTML=head("Resumo da operação","ACOMPANHAMENTO DA RUNVISION")+`
 <div class="cards">
 <article class="metric"><span>Produtos cadastrados</span><strong id="n-products">—</strong><small>Catálogo</small></article>
 <article class="metric"><span>Pedidos registrados</span><strong id="n-sales">—</strong><small>Pedidos e vendas</small></article>
 <article class="metric"><span>Compras registradas</span><strong id="n-purchases">—</strong><small>Entradas</small></article>
 <article class="metric"><span>Clientes cadastrados</span><strong id="n-customers">—</strong><small>Relacionamento</small></article></div>
 <div class="panel"><h3>Primeiros passos</h3><p>Cadastre os produtos, registre as compras recebidas e valide o estoque inicial antes de abrir a loja ao público.</p>
 <div class="quick-actions"><button class="btn primary" data-go="products">Cadastrar produtos</button><button class="btn secondary" data-go="purchases">Registrar compra</button><button class="btn secondary" data-go="sales">Ver pedidos</button></div></div>
 <div class="panel warning"><b>Operação em implantação</b><p>Os módulos de compras, confirmação de vendas, baixa transacional, financeiro e loja pública serão concluídos e testados antes do uso comercial.</p></div>`;
 content.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>openPage(b.dataset.go));
 for(const [id,col] of [["n-products","products"],["n-sales","sales"],["n-purchases","purchases"],["n-customers","customers"]]){
  try{$("#"+id).textContent=await count(col);}catch{$("#"+id).textContent="—";}
 }
}
async function products(){
 content.innerHTML=head("Produtos e estoque","CATÁLOGO / INVENTÁRIO",'<button id="add-product" class="btn primary">＋ Novo produto</button>')+
 `<div class="panel"><div class="table-wrap"><table><thead><tr><th>Produto</th><th>SKU</th><th>Categoria</th><th>Preço</th><th>Estoque</th><th>Status</th></tr></thead><tbody id="product-rows"><tr><td colspan="6">Carregando...</td></tr></tbody></table></div></div>`;
 $("#add-product").onclick=addProduct;
 try{
  const s=await getDocs(query(collection(db,"products"),orderBy("name")));
  $("#product-rows").innerHTML=s.empty?'<tr><td colspan="6">Nenhum produto cadastrado.</td></tr>':
   s.docs.map(d=>{const p=d.data();return `<tr><td>${esc(p.name)}</td><td>${esc(p.sku||"—")}</td><td>${esc(p.categoryName||"—")}</td><td>${money(p.salePrice)}</td><td>${Number(p.stock||0)}</td><td><span class="pill ${p.active?"ok":"muted"}">${p.active?"Ativo":"Inativo"}</span></td></tr>`}).join("");
 }catch{$("#product-rows").innerHTML='<tr><td colspan="6">Erro ao consultar produtos. Verifique o Firestore e as regras.</td></tr>';}
}
async function addProduct(){
 const name=prompt("Nome do produto:"); if(!name?.trim())return;
 const sku=prompt("SKU/código interno:")||"";
 const categoryName=prompt("Categoria:","Suplementos")||"Suplementos";
 const salePrice=Number(prompt("Preço de venda (ex.: 5.00):","0"));
 const unitCost=Number(prompt("Custo unitário (ex.: 1.36):","0"));
 if(!Number.isFinite(salePrice)||!Number.isFinite(unitCost)||salePrice<0||unitCost<0){alert("Preço ou custo inválido.");return;}
 try{
  await addDoc(collection(db,"products"),{name:name.trim(),sku,categoryName,salePrice,unitCost,stock:0,active:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),createdBy:signedUser.uid});
  products();
 }catch(e){alert("Não foi possível salvar o produto. Confira as regras do Firestore.");}
}
async function purchases(){content.innerHTML=head("Compras","ENTRADAS / FORNECEDORES")+'<div class="panel"><p>Módulo reservado para registrar fornecedor, itens, quantidade recebida, custo, frete e pagamento. A entrada de estoque será efetivada por operação validada para impedir duplicidade.</p></div>';}
async function sales(){
 content.innerHTML=head("Vendas e pedidos","COMERCIAL / WHATSAPP")+'<div class="panel"><p>Pedidos iniciados na loja serão identificados como aguardando confirmação. O estoque só será baixado após a confirmação administrativa.</p><div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Total</th><th>Status</th><th>Data</th></tr></thead><tbody id="sales-rows"><tr><td colspan="5">Carregando...</td></tr></tbody></table></div></div>';
 try{const s=await getDocs(query(collection(db,"sales"),orderBy("createdAt","desc"),limit(50)));
 $("#sales-rows").innerHTML=s.empty?'<tr><td colspan="5">Nenhum pedido registrado.</td></tr>':s.docs.map(d=>{const x=d.data();return `<tr><td>${esc(x.orderNumber||d.id.slice(0,8))}</td><td>${esc(x.customerName||"—")}</td><td>${money(x.total)}</td><td>${esc(x.status||"aguardando")}</td><td>${x.createdAt?.toDate?x.createdAt.toDate().toLocaleDateString("pt-BR"):"—"}</td></tr>`}).join("");
 }catch{$("#sales-rows").innerHTML='<tr><td colspan="5">Não foi possível consultar os pedidos.</td></tr>';}
}
function customers(){content.innerHTML=head("Clientes","RELACIONAMENTO")+'<div class="panel"><p>Cadastro e histórico de clientes serão integrados aos pedidos e vendas.</p></div>';}
function finance(){content.innerHTML=head("Financeiro","CAIXA / CONTAS")+'<div class="panel"><p>Receitas recebidas, despesas, contas a pagar e receber serão consolidadas neste módulo.</p></div>';}
function reports(){content.innerHTML=head("Relatórios","ANÁLISE")+'<div class="panel"><p>Vendas por período, margem por produto, giro de estoque, compras por fornecedor e fluxo de caixa.</p></div>';}
function settings(){content.innerHTML=head("Configurações","DADOS DA EMPRESA")+'<div class="panel"><p><b>RunVision</b><br>WhatsApp comercial: (92) 98627-5697<br>Entrega local e retirada.</p><p>As configurações editáveis serão implementadas no módulo seguinte.</p></div>';}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
