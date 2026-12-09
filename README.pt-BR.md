# Conversor de prescrições

[Español](README.md) · [English](README.en.md) · **Português**

Aplicativo web gratuito e instalável que **converte uma prescrição de taxa variável
para o equipamento que vai aplicá-la**, e diz o que pode dar errado antes de você ir
para o campo.

**Tudo é processado no seu dispositivo.** Sem contas, sem histórico, sem analytics,
sem servidor. O arquivo do seu talhão não sai do navegador.

Uma ferramenta da **Espinal** · territorio en datos.

## Para que serve

Uma prescrição de taxa variável quase nunca é montada no monitor. Ela sai de um SIG
— QGIS, ArcGIS — ou de um mapa de produtividade, de um zoneamento, do laudo de um
agrônomo. E é aí que começa o problema: **o arquivo que o SIG escreve não é o arquivo
que o monitor espera.**

Cada marca pede o seu, e o SIG não tem como saber, porque não sabe para qual
equipamento o arquivo vai. Um Trimble FMX procura a prescrição na pasta
`AgGPS/Prescriptions`. Outro equipamento quer a coluna da dose com um nome exato, ou
o nome do arquivo curto, ou litros por hectare e não metros cúbicos.

O que acontece então é uma de três coisas: o monitor não abre o arquivo; abre e não
encontra a dose; ou — a pior — abre, encontra alguma coisa e aplica outra. As três
são descobertas com a máquina ligada e alguém esperando.

**Esta ferramenta converte e revisa.** Você carrega o shapefile, escolhe o
equipamento, e sai o arquivo com a pasta, o nome, a coluna e a unidade que aquele
equipamento pede, mais um mapa de teste e um relatório de auditoria. Se o arquivo
chegou de outra pessoa e você só quer saber se vai funcionar no seu monitor, ele
revisa sem converter nada.

Antes de deixar você exportar, verifica 15 coisas: o sistema de coordenadas, os nomes
dos campos, os vértices de cada polígono, as unidades, as doses fora da faixa do
equipamento, o balanço de produto e o limite do talhão. O que não pode ser verificado
porque o perfil do equipamento não declara o dado **não conta como aprovado**: é
informado separadamente. E nenhum reparo que mude uma área ou uma dose é aplicado
sozinho: você vê o antes, o depois e a diferença, e aplica você mesmo.

E se usa onde é necessário: **instalado e sem conexão.** Ao lado da máquina quase
nunca tem sinal.

## O que não faz

- **Não define doses, produtos nem momentos de aplicação.** Isso é decisão do
  produtor ou do seu agrônomo. Esta ferramenta traduz e audita o que você já
  decidiu; não aconselha.
- **Não substitui o teste no próprio monitor.** É para isso que exporta a folha
  «Teste parado»: o arquivo pode estar impecável e o equipamento ainda assim fazer
  algo diferente.
- **Nunca adivinha o sistema de coordenadas.** Se o `.prj` falta ou não é entendido,
  ele pergunta; nunca supõe.
- **Não inventa dados de equipamentos.** Cada campo de cada perfil carrega a sua
  fonte, e um perfil nunca começa como «Verificado».

## Situação

Em construção, e utilizável: a leitura de shapefiles, as 15 regras de auditoria, o
limite do talhão (opcional), os reparos com o seu orçamento de erro, o registro
encadeado, a exportação com o mapa de teste e o relatório em PDF/JSON, a verificação
de equipamentos, a instalação para uso sem conexão, vários produtos no mesmo arquivo
e a conversão de datum e de unidade estão prontos. O que falta não é código: as
fontes dos dados que alguns perfis ainda não declaram, e a verificação em
equipamentos reais.

O README em espanhol tem o detalhamento marco por marco.

## Comandos

```bash
npm install          # instalar (versões exatas; npm ci na CI)
npm run dev          # servidor de desenvolvimento
npm run build        # pacote de produção em dist/
npm test             # testes, incluindo a paridade dos três idiomas
npm run typecheck    # tipos
npm run licencias    # revisão das licenças das dependências
npm run red          # zero origens externas em dist/ (rodar depois do build)
npm run verificar    # tudo o que está acima, em ordem
node scripts/icono.mjs   # regenera os ícones do app instalável
```

## Testes

Os testes ficam em `tests/`, um arquivo por assunto, e rodam com **vitest**:

```bash
npm test                 # todos, uma vez
npm test reglas          # só os arquivos com «reglas» no nome
npm run test:watch       # rodam de novo a cada vez que você salva
```

Estão em `tests/*.test.ts`, no mesmo idioma do código, e **cada um explica no começo
o que fixa e por quê**: não são uma lista de verificação, são o registro do que não
pode acontecer de novo. Vários nomeiam o erro que os originou.

Os dados que eles usam são montados pelo próprio código. Não há arquivos de clientes
no repositório: a geometria vem de `tests/fixtures/limites.ts` e os shapefiles são
escritos pelo escritor do próprio projeto, então um teste que falha pode ser
reproduzido sem ter o arquivo de ninguém.

### Testar com os seus próprios arquivos

É para isso que serve `archivos-locales/`. Coloque ali um shapefile — ou o `.zip` —
e rode:

```bash
npm test archivos-locales
```

Ele imprime uma ficha por arquivo: coordenadas, com qual codificação o texto foi
lido, geometrias, área e colunas. Com a pasta vazia o teste é ignorado.

**O que você colocar ali nunca é versionado** (está no `.gitignore`). As instruções
completas, e o que ele verifica e o que não, estão em `archivos-locales/LEEME.md`
(em espanhol).

## Instalação e uso sem conexão

É um PWA: no menu do navegador, «Instalar» ou «Adicionar à tela de início». Depois
disso abre sem conexão, que é onde ele é usado: ao lado da máquina.

O service worker guarda **o app**, não os arquivos de ninguém. Ele é gerado no build
com a lista exata de arquivos (`vite.config.ts`), e só responde a pedidos GET da
mesma origem.

## Documentos

| O quê | Onde |
|---|---|
| Guia de uso, nos três idiomas | `content/guia/` |
| Termos de uso, nos três idiomas | `content/legal/` |
| Como adicionar um perfil de equipamento | `data/perfiles/LEEME.md` |
| Perfis de equipamentos | `data/perfiles/` |
| Testar com os seus próprios arquivos | `archivos-locales/LEEME.md` |
| Segurança | `SECURITY.md` |

Os documentos de projeto — produto, interface, plano e registro de decisões — não são
publicados. O que é necessário para entender, compilar e modificar o programa está
aqui, que é o que a AGPL exige.

## Licenças

- **Código:** AGPL-3.0-only (`LICENSE`), com licença comercial opcional. Quem
  oferecer uma versão modificada como serviço tem que oferecer o código-fonte aos
  seus usuários.
- **Dados dos perfis de equipamentos:** CC BY 4.0.
- **Tipografias:** Barlow Condensed e Atkinson Hyperlegible Next, as duas sob a SIL
  Open Font License 1.1 (`public/licencias/`).

## Contribuir

O mais valioso é uma **verificação de monitor**: rodar um arquivo exportado em um
equipamento real e contar o que aconteceu. O app monta o relato sozinho, no passo 7:
leva o equipamento, a versão do perfil e o que você viu na tela, e nada do seu
arquivo nem do seu talhão.

Para isso, e para qualquer outra coisa, use os issues do repositório. Para um
problema de segurança, veja `SECURITY.md`.
