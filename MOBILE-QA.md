# Critérios de aprovação — iPhone

A revisão de celular é independente da revisão de regras de negócio. Um teste de Node/DOM simulado não pode aprovar aparência, dimensões, toque ou comportamento do teclado do Safari.

## Suíte automatizada

- `node mobile-audit.cjs --static`: verifica estrutura, PWA standalone, viewport-fit, presença de reservas para safe area, declarações de tamanhos, identificadores e ações. **Não comprova geometria real.**
- `node mobile-audit.cjs --browser`: executa Playwright com WebKit, em perfis móveis de 320×568, 375×667, 390×844, 430×932. Requer navegador instalado. `BROWSER_ENGINE=chromium` é uma alternativa, não substitui a validação do Safari. `BROWSER_PATH=/caminho/do/browser` permite selecionar binário instalado.
- `node --test tests.cjs`: regressão do núcleo, persistência e templates DOM simulados.
- `node --test` não executa o teste de navegador automaticamente; rode-o em separado.

## Bloqueadores de aprovação

1. Sem rolagem horizontal da página ou do formulário e sem controles cortados em qualquer das quatro larguras.
2. Cinco destinos no rodapé: Painel, Vendas, Estoque, Clientes e Mais. Financeiro e Ajustes alcançáveis pelo menu Mais.
3. Alvos de toque medidos de, no mínimo, 44×44 CSS px. Fontes dos campos editáveis de, no mínimo, 16 CSS px, reduzindo o zoom automático no iOS.
4. Nav inferior não poderá ocultar botões, textos essenciais, controles ou última linha de uma lista. Rodapé deve incluir safe area e reserva equivalente de conteúdo.
5. Formulários/modais cabem na tela (com scroll interno se necessário); fechar e salvar alcançáveis. Foco e campo de quantidade mensuráveis na emulação. 
6. Vendas, estoque, CRM e financeiro continuam integrados. Venda com dois itens baixa os saldos corretos; editar e cancelar devolve os saldos esperados. A ficha do cliente mostra a aquisição. Pesquisa de cliente filtra registros. Ajuste de estoque permanece acessível.
7. Nenhuma exceção JavaScript em navegação e fluxos testados.
8. Aparência de aplicativo: ações prioritárias sem abrir várias páginas, cards de leitura rápida, hierarquia consistente, sem tabelas de desktop transformadas em longas folhas de dados como experiência principal. Avaliação visual qualitativa separada.

## Aceitação em aparelho físico (não substituível por emulação headless)

No iPhone real, instalar na tela inicial via Safari e verificar:

- Barra inferior livre do indicador de início e da barra do Safari tanto no site quanto em modo standalone.
- Abrir venda, pesquisar cliente/produto, selecionar, alterar quantidade e preço. Ao surgir o teclado, o campo focado e as ações não podem ficar inacessíveis; fechar teclado não deve deixar conteúdo deslocado.
- Aumentar texto/tamanho de fonte do iOS e testar nomes muito longos.
- Girar aparelho e voltar para retrato. Nenhuma linha de conteúdo deve exceder a tela.
- Confirmar que o usuário retorna facilmente ao módulo em que estava após vender, e que valores e quantidades permanecem corretos.
- Após instalação e primeira recarga online, ativar modo avião, reabrir PWA e consultar dados. Não aceitar instalação/offline como aprovadas sem este teste/dispositivo.

## Limitação da fiscalização automatizada

Mesmo WebKit emulado não é um iPhone físico. Ausência do binário local ou falha de máquina remota gera **NÃO EXECUTADO**, nunca aprovação. A inspeção do CSS é qualitativa e sujeita a diferenças do navegador.
