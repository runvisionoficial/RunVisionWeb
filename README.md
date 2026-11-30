# RunVision — Firebase conectado (base v1.1)

## Configuração incluída
O arquivo `src/firebase.js` já contém a configuração Web enviada para o projeto `runvision-gestao`, usando Firebase JS SDK 13.4.0.

## 1. Ativar Authentication
Firebase Console > Authentication > Começar > Método de login > E-mail/senha > Ativar.

## 2. Criar Firestore
Firebase Console > Firestore Database > Criar banco de dados > modo de produção.
Escolha a localização mais próxima dos clientes e da operação; a região não pode ser trocada facilmente depois.

## 3. Publicar regras do Firestore
Copie `firebase/firestore.rules` para Firestore Database > Regras > Publicar.

## 4. Criar o primeiro administrador
- Authentication > Users > Adicionar usuário.
- Cadastre seu e-mail e uma senha forte.
- Copie o UID do usuário.
- Firestore > iniciar coleção `users`.
- ID do documento: exatamente o UID.
- Campos:
  - `role` (string): `admin`
  - `active` (boolean): `true`
  - `email` (string): seu e-mail.

Sem esse documento de perfil ativo, o login será recusado pelo painel e pelas regras.

## 5. Storage
O arquivo `firebase/storage.rules` contém regras iniciais para imagens de produtos. Ative Storage quando for implementar uploads e confira o plano/custos exigidos pelo Firebase no Console.

## 6. Publicação
Envie a pasta do projeto para o repositório GitHub e ative GitHub Pages apontando para a raiz. Como o projeto usa módulos ES e imports HTTPS do Firebase, abra pelo endereço HTTPS publicado; não use file://.

## Coleções previstas
products, categories, suppliers, customers, purchases, sales, stock_movements, expenses, payments, settings e users.

## Limites desta entrega
Esta versão conecta Firebase Authentication e Firestore, lê produtos e pedidos e permite cadastro básico de produtos. Compras completas, baixa de estoque transacional, financeiro, pedidos públicos gravados com segurança e loja virtual ainda precisam ser implementados e testados antes de operar vendas reais.

## Segurança
A configuração Firebase Web é destinada ao cliente. Nunca publique service-account keys, senhas ou credenciais privadas. Regras Firestore e Storage são obrigatórias; a API key não substitui controle de acesso.
