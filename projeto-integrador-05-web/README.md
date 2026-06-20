# TryEase Web

Conversão do app React Native (Expo/Snack) **TryEase** para uma aplicação web,
em **um único arquivo `TryEase.html`** (HTML + CSS + JS), conforme solicitado.

## Como executar

1. Baixe o arquivo `TryEase.html`.
2. Dê duplo clique para abrir no navegador (Chrome, Edge ou Firefox atualizados),
   **ou** sirva localmente para evitar qualquer restrição de navegador a arquivos
   locais:
   ```bash
   python3 -m http.server 8080
   # depois abra http://localhost:8080/TryEase.html
   ```
3. **É necessária conexão com a internet** na primeira vez que o navegador carrega
   a página, pois o React, o Babel (compilador de JSX) e os ícones (Ionicons) são
   carregados via CDN — não há etapa de build. Depois de carregado, todo o
   restante do app funciona normalmente; os dados ficam salvos no próprio
   navegador (`localStorage`), então funcionam mesmo sem internet em acessos
   seguintes, desde que os scripts de CDN já tenham sido cacheados pelo navegador.

## Sobre a logo

O prompt indicava o caminho local
`C:\Users\Levi\Downloads\projeto-integrador-05-web\assets\TryEase_Logo`,
que existe apenas na sua máquina e não pôde ser acessado durante a conversão.

O código já está preparado para usá-la automaticam* assim que você:

1. Criar uma pasta `assets/` ao lado do `TryEase.html`;
2. Colocar o arquivo da logo como `assets/TryEase_Logo.png` (mesmo nome usado
   no projeto original, `require('./assets/TryEase_Logo.png')`).

Até lá, o app exibe o mesmo **fallback** que o projeto original já usava quando
a imagem não é encontrada: um quadrado com a letra "T" estilizada na cor
primária do tema — exatamente o comportamoento do componente `TryEaseLogo()`
no código React Native fornecido.

## O que foi convertido (substituições de plataforma)

| React Native / Expo                         | Web                                                   |
|----------------------------------------------|--------------------------------------------------------|
| `AsyncStorage`                               | `localStorage` (mesmo padrão de chave/valor)           |
| `expo-crypto` (hash SHA-256 da senha)        | `window.crypto.subtle.digest` (Web Crypto API nativa)  |
| `@expo/vector-icons` (Ionicons)              | Componente web oficial `<ion-icon>` (mesmo catálogo de nomes de ícone, ex. `home`, `sparkles`, `trending-up`) |
| `Animated` (API de animação do RN)           | Transições/keyframes CSS                                |
| `View`, `Text`, `TouchableOpacity`, etc.     | `div`, `span`, `button`, etc. com classes CSS           |
| React Navigation (bottom tabs)               | Navbar fixa no topo (desktop) + bottom tab bar (mobile) |
| `SafeAreaProvider` / `useSafeAreaInsets`     | Não necessário (sem notch/safe-area no navegador)       |
| `Share.share()` (exportar CSV)               | Download de arquivo via `Blob` + link temporário        |
| `Alert.alert()` / `Alert` de confirmação     | `window.alert()` / `window.confirm()`                   |

A **lógica de negócio foi mantida 1:1**: todas as funções de cálculo
(`calcStats`, `calcRanking`, `calcAdherenceByMonth`, `calcMonthlyByYear`, etc.)
foram copiadas exatamente como estavam no arquivo original, incluindo os
comentários de correção do algoritmo de ranking — nenhuma regra de negócio
foi alterada.

## Adaptação para navegação (única mudança estrutural permitida)

- A **bottom tab bar** do app mobile (Início / Gráficos / + / Histórico / Perfil)
  foi convertida em uma **navbar fixa no topo**, visível em telas largas
  (desktop/tablet), com:
  - logo + nome do app à esquerda;
  - os 4 itens de navegação ao centro, com destaque visual no item ativo
    (sublinhado + fundo destacado, na cor `--tabActive` de cada tema);
  - o botão de adicionar transação (+) e o avatar do usuário à direita.
- Em telas estreitas (`< 880px`), a navbar de links desaparece e uma
  **bottom tab bar** equivalente à original volta a aparecer fixa na parte
  inferior, com o botão "+" elevado no centro — replicando exatamente o
  comportamento mobile do app nativo.

## Adaptação para 1920×1080 (Full HD)

- Dashboard, Gráficos e Perfil passam a usar um **grid de 2 colunas** (`te-dash-grid`,
  `te-charts-grid`) em telas largas, em vez da coluna única do mobile — assim o
  saldo/categorias ficam ao lado das metas/ranking/transações, e os dois
  gráficos (mensal e de aderência) ficam lado a lado.
- Largura máxima de conteúdo de `1680px`, centralizada, com respiro lateral
  (`padding: 28px 36px`) para não esticar componentes pensados para telas
  estreitas até a borda da tela em monitores muito largos.
- Histórico de transações usa `grid-template-columns: repeat(auto-fill, minmax(420px, 1fr))`
  para mostrar várias transações por linha em telas largas, em vez de uma
  lista vertical única.
- Abaixo de `1200px` os grids de 2 colunas colapsam para 1 coluna; abaixo de
  `880px` a navbar e os componentes voltam ao layout mobile original.

## Estrutura de entrega

```
TryEase.html      ← arquivo único, abrir diretamente no navegador
app.js            ← código-fonte JS isolado (referência/manutenção)
style.css         ← CSS isolado (referência/manutenção)
assets/           ← pasta para colocar TryEase_Logo.png
README.md         ← este arquivo
```

`app.js` e `style.css` são mantidos separadamente apenas como referência de
código mais fácil de revisar/editar — o arquivo que efetivamente deve ser
aberto e distribuído é o `TryEase.html`, que já contém os dois embutidos.

## Limitações conhecidas

- Por ser tudo client-side, **os dados de cada usuário ficam apenas no
  navegador onde a conta foi criada** (no `localStorage` daquele navegador/
  computador específico) — assim como o app original ficava isolado no
  armazenamento do dispositivo. Não há um servidor/banco de dados central.
- Limpar o cache/dados do navegador apaga as contas e transações salvas,
  da mesma forma que desinstalar o app mobile apagaria os dados locais.
