---
lang: pt-BR
tipo: guía completa
version: 0.2
nota: Os ids de seção (entre chaves) são iguais nos três idiomas. Não mudar. Primeira tradução; revisão por falante nativo pendente.
---

## Como funciona {#como-funciona}

Você carrega o mapa e escolhe o equipamento. O app confere o arquivo contra o que esse equipamento pede e mostra o que precisa ser corrigido.

Se uma mudança altera hectares ou taxas, você vê o custo antes de aplicá-la. Nada disso acontece sozinho.

No final você leva duas coisas: o arquivo para o equipamento e um relatório. Se for
testar parado, marque a caixa em Exportar e sai também um mapa de teste.

1. Equipamento: escolha terrestre, drone ou avião, o que você vai aplicar (pulverizar, fertilizar ou semear) e o modelo.
2. Arquivo: carregue a prescrição.
3. Dados: confirme a coluna, a unidade e o que a taxa representa. Aqui também pode
   informar, se quiser, três dados do trabalho que nenhum arquivo traz: a largura de
   trabalho, o degrau do seu controlador de vazão e de quando é o dado com que você
   desenhou a prescrição. Com cada um o app verifica mais uma coisa. Se deixar
   vazios não acontece nada: essas três ficam sem verificar e o relatório diz isso.

   A data do dado não muda nada do arquivo, só coloca isso à sua frente. Uma
   prescrição não diz de quando é o dado com que foi desenhada, então se aplica em
   novembro um mapa de agosto sem que ninguém note. Quanto é muito depende da
   cultura e do que você mediu, então damos a cifra e a decisão é sua.
4. Revisão: leia o que encontramos.
5. Correções: aceite ou rejeite cada proposta.
6. Exportar: escolha para onde vai levar.
7. Conclusão: baixe o relatório.

## O que você precisa {#que-necesitas}

- Uma prescrição em shapefile: os arquivos .shp, .shx, .dbf e .prj, ou um .zip que os contenha.
- O modelo do equipamento com o qual você vai aplicar.
- Um pendrive, um cartão microSD ou o celular, para levar o arquivo.
- A unidade da taxa, e se são litros de calda ou de produto.

- Opcional: o limite do talhão, em shapefile, KML ou GeoJSON.

## Como carregar o arquivo {#cargar-el-archivo}

Há várias formas. Use a que ficar mais à mão.

- **Escolher arquivos.** Toque em «Escolher arquivos» e marque os quatro de uma vez. No celular, mantenha o primeiro pressionado e toque nos outros.
- **Arrastar e soltar.** No computador, arraste os arquivos ou a pasta para a caixa.
- **Enviar um .zip.** Se o mapa chegou compactado, carregue o .zip como está. Nós o abrimos no seu dispositivo.
- **Pelo celular.** O seletor do sistema mostra seus downloads, seu Drive e os arquivos que chegaram por e-mail ou WhatsApp.
- **De um pendrive ou cartão microSD.** Conecte e escolha os arquivos de lá. Se o celular não detectar, copie os arquivos para Downloads e carregue de lá.
- **Testar com um exemplo.** Na tela inicial, «Testar com um exemplo» carrega um mapa de amostra e deixa você no passo 1 com o arquivo já lido: você só escolhe o equipamento e segue em frente. Quando depois começar um trabalho de verdade, o exemplo sai sozinho: nunca se mistura com o seu.

**Se faltar algo.** Sem o .shp, o .shx ou o .dbf não dá para ler o mapa. Sem o .prj não adivinhamos o sistema de coordenadas: peça o arquivo a quem fez o mapa ou informe qual é. O que você informar fica registrado no relatório.

**Se a tabela e o mapa não têm a mesma quantidade.** Não dá para saber qual taxa é de cada polígono, então o app bloqueia: exporte o shapefile outra vez no seu SIG. E se há polígonos marcados como apagados que continuam no arquivo, ele os mostra no mapa e pede que você confirme, porque contam e são exportados com a sua taxa.

Por enquanto aceitamos shapefile. Os arquivos não saem do seu dispositivo.

**Se aparecer «Você voltou de onde parou».** É que o celular fechou o app enquanto você estava em outra coisa. O equipamento e os dados que você tinha informado voltam no lugar; o arquivo não, porque nunca é guardado. Escolha-o de novo e siga de onde estava.

## Limite do talhão (opcional) {#limite-del-lote}

**O limite tem que estar no mesmo sistema de coordenadas que a prescrição.** É o erro mais caro e o mais difícil de ver: se a prescrição vem em graus e o limite em UTM (metros), os metros são lidos como graus, o talhão cai em outro lugar do planeta e tudo dá «fora do talhão». Aconteceu com arquivos reais: 0 ha dentro, 21 ha fora e um talhão de 36 mil milhões de hectares, sem nenhuma mensagem de erro. Agora conferimos e, se não coincidirem, esse limite não é usado nem exportado. Oferecemos um botão para colocar o limite no sistema da prescrição; move o limite, nunca a prescrição, e fica anotado no registro. O mesmo quando a superfície do talhão é impossível, caso o .prj minta ou falte.

O limite do talhão é o contorno da área onde você vai aplicar. Carregá-lo é opcional. Sem ele, o resto da revisão funciona igual.

**O que verifica**

- Se o limite e a prescrição estão no mesmo lugar. Se não coincidem, pode ser outro talhão, um sistema de coordenadas declarado errado ou eixos invertidos.
- Se não há taxa fora do talhão.
- Se não há taxa sobre exclusões: lagoas, casas, matas, linhas de energia.
- Quantos hectares você trata sobre os hectares do talhão.

**Formatos que aceitamos**

- **Shapefile:** o .shp e o .prj, soltos ou dentro de um .zip. O .shx e o .dbf não são necessários para a revisão.
- **KML:** um .kml ou um .kmz. As coordenadas são lidas como longitude e latitude (WGS84).
- **GeoJSON:** um .geojson ou um .json. É lido como longitude e latitude (WGS84); se o arquivo declarar outro sistema, respeitamos.

A prescrição, por enquanto, só é aceita em shapefile.

**Como carregar**

- Na etapa Arquivo, na caixa «Limite do talhão (opcional)». Servem as mesmas formas da prescrição: escolher arquivos, arrastar e soltar ou enviar um .zip.
- Se você esqueceu, adiciona depois em Revisão, com «Adicionar o limite».
- Os arquivos não saem do seu dispositivo. Se um KML trouxer vínculos para imagens ou outros arquivos da internet, não os baixamos.

**O que lemos do arquivo.** Só os polígonos. Pontos, linhas e vínculos são ignorados, e avisamos quantos eram.

**Se você desenhou uma rota em vez de um polígono.** Oferecemos transformá-la em polígono e mostramos a área resultante. Você confirma.

**Polígonos dentro de outros.** Se o arquivo traz um polígono dentro de outro, perguntamos se é uma exclusão (por exemplo, uma lagoa) ou um talhão separado. Se traz vários talhões, você escolhe os que correspondem a este trabalho. O que você responder fica registrado.

**Se o limite tem problemas.** Um limite com erros não bloqueia a prescrição: ela sai do mesmo jeito, sem o limite, e Exportar e o relatório avisam. Você pode corrigi-lo e carregar de novo, ou seguir assim. Se o problema são os furos, você os tira em Correções e eles ficam como exclusões.

**Se a prescrição sai do talhão.** Mostramos quantos hectares e quanto produto ficam de fora. Recortar no limite ou remover a taxa sobre uma exclusão muda hectares e taxas: você vê o antes e o depois com o custo e confirma. Nada é aplicado sozinho.

**O que fica no relatório.** Se você carregou, o resumo e os resultados. Se não, o relatório diz «Não carregado» e lista as verificações que não foram feitas.

**O que não faz.** Não desenha limites por você. Não verifica distâncias de segurança nem normas: só vê as exclusões que você carregou.

## O que você vai aplicar {#tarea}

No passo 1, entre o tipo de equipamento e o modelo, você declara a tarefa: pulverizar, fertilizar ou semear. Não a deduzimos da unidade que você escolhe, porque deduzir dava errado: fertilizar líquido se mede em L/ha igual a pulverizar, e semear em kg/ha igual a fertilizar.

A tarefa decide três coisas:

- **Quais unidades são oferecidas** no passo 3. Só as dessa tarefa, não todas juntas.
- **Se perguntamos sobre a calda.** Semeando ou fertilizando não há mistura a preparar, então a coluna é o produto e a pergunta não se faz.
- **Se o equipamento tem prescrição documentada para essa tarefa.** Se não, marcamos no cartão do modelo na hora de escolher, e fica como aviso a confirmar na Revisão.

Esse aviso não diz que o equipamento não pode fazer a tarefa. Diz algo mais preciso: **não encontramos documentado que ele leia um mapa de doses para essa tarefa**.

A diferença é real. Um DJI Agras T100 espalha semente e fertilizante sólido, a própria DJI diz na ficha. Mas no manual dele a expressão «variable rate» aparece uma única vez, dentro da seção de pulverização, e o capítulo de operação não tem parte de espalhamento. Ou seja: a máquina semeia, e nós não temos com o que montar uma prescrição de semeadura que ela vá ler. O mesmo com a XAG, que documenta a dose variável para «pesticides, fertilizers or growth regulator» e não nomeia a semente.

Por isso avisa e não bloqueia. Se você testou e funcionou, escreva para nós e somamos com o seu caso como fonte.

## Os dados da prescrição {#datos}

- **Coluna de taxa.** A que tem a quantidade por hectare. Precisa ser numérica, sem vazios nem negativos.
- **Unidade.** A da coluna: L/ha, mL/ha ou g/ha ao pulverizar, kg/ha ao adubar, sementes por hectare ou por metro ao semear. Um erro aqui muda todos os totais.
- **Calda ou produto.** Se a taxa são litros de calda (como em muitos drones) ou de produto. O total depende disso.
- **Taxa fora da zona.** O que o equipamento aplica onde o mapa não tem dado: zero, ou a mínima do seu mapa. Se você deixar sem definir, é preciso colocá-la no monitor.
- **Total esperado.** É opcional. Se você informar, avisamos quando o cálculo diferir em mais de 10%.

Exemplo com números inventados, talhão de 500 ha: zona A, 80 ha a 3 L/ha são 240 L. Zona B, 120 ha a 1,5 L/ha são 180 L. Total: 200 ha tratados e 420 L.

## Cores e marcas {#colores-y-marcas}

**Faixas de estado.** Cada achado leva uma faixa, um ícone e um texto. A cor nunca vai sozinha.

- Vermelho, Bloqueia: não dá para seguir até resolver.
- Amarelo, Avisa: dá para seguir, mas é preciso confirmar antes de exportar.
- Azul, Informa: só para você saber.
- Verde, Pronto: está em ordem.

As cores lembram as dos rótulos de agroquímicos porque são as que você já conhece. Aqui elas não falam de toxicidade.

**Quando o app está pensando.** Com arquivos grandes, procurar os polígonos que se sobrepõem leva alguns segundos. Enquanto isso, aparece no alto uma faixa amarela que diz «Estamos calculando» e os botões de seguir e de exportar ficam apagados: ainda falta uma verificação, então o arquivo não está totalmente conferido e não deixamos você avançar como se estivesse. Enquanto calcula, a faixa mostra o quanto já foi, em porcentagem. Fica presa no alto, então não some quando você desce na página. Quando termina, a faixa fica verde e some sozinha. Você pode continuar inserindo dados enquanto isso; a conta roda à parte e não trava a tela. Se o cálculo não puder ser feito com alguns polígonos, a Revisão mostra como advertência e é preciso confirmar para exportar. Não quer dizer que estejam errados, quer dizer que não foi possível olhar. Com «Ver no mapa» você vê quais são: confira no seu SIG.

**Selos de verificação.** Ficam junto ao nome do equipamento e têm forma de selo, para não serem confundidos com as faixas.

- Documentado: há fontes, falta o teste parado.
- Verificado: foi testado em um monitor real.
- Confirmado: dois testes de pessoas e máquinas diferentes.
- Divergente: as fontes se contradizem. Mostramos as duas versões.
- Desatualizado: há firmware mais novo que o testado, ou o teste é antigo.

## Correções {#reparaciones}

- **Técnicas.** Mudam o arquivo, mas não a área nem a taxa: reprojetar para WGS84, agrupar as zonas de mesma taxa, unir os sobrepostos com a mesma taxa. Também dependem do seu botão, e ficam no relatório. A única coisa que o app faz sozinho é encurtar ou renomear a coluna e o arquivo ao exportar, se o seu equipamento pedir, e ele avisa.
- **Com custo.** Mudam hectares, produto ou taxa: simplificar o contorno, reduzir a três doses, reamostrar ou aumentar para a largura de trabalho, recortar ao limite do talhão. Nunca se aplicam sozinhas. Você vê o antes e o depois, e confirma.

A reamostragem é a que resolve a troca de plataforma. Se uma prescrição desenhada com células de 4 m para um drone vai ser aplicada por uma barra de 24 m, a barra não consegue dar uma dose diferente dentro da própria largura: ela mesma faz a média, e o que se aplica deixa de ser o que o mapa diz. Ao reamostrar, o mapa é refeito sobre uma grade da sua largura de trabalho: cada célula fica com uma única dose e as vizinhas de igual dose se unem, então saem zonas limpas e não uma grade à vista. Os pedacinhos soltos desaparecem porque deixam de existir, não porque sejam apagados. A área cresce um pouco, porque uma célula cobre também o que dentro dela não tinha prescrição, e isso você vê no quadro de custos antes de confirmar. Se você tem o limite do talhão carregado, o resultado é recortado contra ele e a borda do trabalho continua sendo a do talhão.

Qual dose fica em cada célula é você quem escolhe, e há três cartões, cada um com o seu custo à vista:

- **A maior.** O produto total sobe. Para um herbicida, onde ficar curto custa mais do que passar.
- **A menor.** Ele cai. Para um insumo caro, ou um produto que você não quer que chegue onde não deve.
- **A que mais cobre.** A dose que ocupa mais área dentro da célula. É a que preserva melhor a forma do mapa e a indicada quase sempre.

Nenhum dos três inventa uma dose: o valor que sai já estava no seu mapa. Se trazia três classes, continua trazendo três.

Reduzir a três doses funciona igual: junta as parecidas em três grupos e você escolhe se cada grupo fica com a sua dose maior, com a menor ou com a que mais cobre. Nunca com uma média.

Qualquer correção pode ser desfeita. E se depois de corrigir você mudar um dado com o qual ela foi calculada —a coluna, o equipamento, o arquivo, a largura, o limite—, a correção é retirada, o mapa volta a ser o do arquivo e o app avisa: se precisar dela, aplique de novo. O mesmo com um aviso que você já tinha confirmado: se muda o que ele diz, o app pergunta outra vez.

Se você mudar algo depois de exportar, exporte de novo: os arquivos que você já salvou não têm essa mudança, e o app avisa.

### Mapas de manchas {#manchones}

**Olhe a linha «Doses distintas» no quadro de custos.** Diz quantos valores de dose sobram depois de reparar. Muitos monitores têm limite de classes, então é a cifra que decide se o arquivo vai caber no equipamento.

Para isso existe **aumentar as manchas até a largura de trabalho**. Cada zona mais estreita que a sua largura cresce até alcançá-la, centrada no mesmo lugar, e as que ficam se sobrepondo com a mesma dose são fundidas em uma. As que já eram mais largas não se tocam. Se duas de dose diferente ficam se sobrepondo, o app avisa antes de você aplicá-la: ali não há uma dose definida.

O motivo é simples: um equipamento não coloca menos que a sua faixa. Passar com 7 m de largura por cima de uma mancha de 4 m trata 7 m, não 4. Antes de aumentar, o arquivo dizia uma coisa e a máquina ia fazer outra; depois diz o que de fato vai acontecer. Soma superfície e soma produto, e as duas cifras estão à vista antes de aplicar.

**Aqui não se apaga nada.** Os pedacinhos que o recorte contra o limite deixa não são eliminados: assumem a dose da zona grande mais próxima e se fundem com ela. A superfície se conserva inteira e o que cai é a quantidade de objetos, que era o problema de levá-los ao monitor. Um pedacinho não é lixo, é talhão.

### Como ficou o talhão {#como-quedo}

Depois de aplicar uma reparação aparece o mapa com o resultado. As cifras da tabela podem dar todas razoáveis e o talhão ficar partido mesmo assim, e isso numa tabela não se vê. Olhe o mapa antes de seguir: dessa tela você ainda pode desfazer.

## Modo especialista {#modo-experto}

É para quem sabe o que faz e precisa sair do caminho normal. Ativa-se pelo menu e desativa-se quando quiser. Ao recarregar a página ele volta a ficar desligado.

**O que permite.**
- Seguir mesmo com um bloqueio. A exceção é um mapa em metros: ele sempre precisa ser passado para WGS84.
- Exportar o limite do talhão mesmo com um problema.

**O que muda.** Aparece uma moldura preta e o aviso «Registrando decisões». Cada decisão fica no registro e no relatório, com o motivo se você o escrever.

**O que nunca muda.** O registro não é desligado. As impressões digitais dos arquivos são sempre calculadas. A caixa «Teste parado» continua na exportação.

**Se você não o usar, isso também fica documentado.** O relatório diz «Modo especialista: não usado». E registra do mesmo jeito o que você decidiu: avisos confirmados, correções aplicadas, rejeitadas ou desfeitas.

Se você pulou um bloqueio, o relatório mostra isso no topo de tudo.

## Levar ao equipamento {#llevarlo-al-equipo}

- **Pendrive.** Use um que o seu monitor leia; confira no manual o formato que ele pede (muitos pedem FAT32). O app cria a pasta e os nomes que esse equipamento pede. Ejete pelo sistema antes de retirar.
- **MicroSD.** É o caso dos drones. É salvo na pasta que o perfil indica.
- **Compartilhar.** No celular abre-se o menu de compartilhar, para enviar por e-mail ou para outro app.
- **Baixar.** Baixa um .zip com tudo. Dependendo do navegador, o app pode gravar direto no pendrive; se não, baixe e copie.

### Equipamentos ISOBUS: a pasta TASKDATA {#isoxml}

Se o seu equipamento aceita ISO-XML, além do shapefile sai uma pasta **TASKDATA** com um arquivo `TASKDATA.XML` dentro. São dois caminhos para a mesma prescrição: o shapefile entra pela pasta que o monitor lê, o TASKDATA pelo controlador de tarefas ISOBUS. Use o que o seu terminal e o seu implemento pedirem. Há terminais que leem o TASKDATA sozinhos: se você vai usar o shapefile, não o copie.

O ISO-XML é uma norma, não o formato de uma marca. Mas a norma permite desenhar as zonas de duas maneiras, com polígonos ou com uma grade, e aqui elas saem com polígonos. Nos guias de dois terminais que revisamos, o mapa é sempre uma grade (um arquivo `.bin`). Antes de contar com o TASKDATA, teste parado.

Quatro casos em que **não** sai, e o relatório diz qual foi:

- **A prescrição tem mais de 254 zonas.** Não é limite nosso: o formato numera as zonas com um único byte. As correções que juntam ou aumentam zonas baixam esse número.
- **A dose está em sementes por metro.** Para esse formato teria que virar milímetros entre sementes, e isso muda o que o mapa significa. Essa decisão é sua, não nossa.
- **O arquivo leva dois produtos.** Por enquanto o ISO-XML sai com um só. O shapefile leva os dois.
- **Uma dose não cabe no formato.** É grande demais, ou tão pequena que ali ficaria em zero.

Nos quatro casos o shapefile sai normalmente.

## Teste parado {#proba-parado}

Isso se faz com o mapa de teste, que só sai se você pedir: em Exportar, marque
«Gerar também o mapa de teste». Vai na raiz e nunca na pasta da prescrição, porque
são cinco polígonos de brinquedo e lá dentro alguém pode aplicá-los achando que são
a receita.

Com o equipamento parado, carregue-o no monitor e confirme cinco coisas:

1. Lê o arquivo.
2. A coluna e a unidade são as corretas.
3. Os valores que mostra são os esperados.
4. Corta em zero e fora da zona.
5. Aceita multiparte.

Esta lista pode ser impressa.

## Erros frequentes {#errores-frecuentes}

- **O monitor não vê o arquivo.** Confira a pasta, o nome e se os quatro arquivos estão juntos.
- **A coluna sai com outro nome.** Se o equipamento espera um, o app a grava com esse nome ao exportar, com as mesmas doses. O relatório e a folha de teste dizem como ficou.
- **O total dá milhares de litros.** Quase sempre é a unidade: a coluna estava em mL/ha e foi lida como L/ha.
- **O mapa tem mais polígonos do que o monitor aceita.** Por exemplo, o Cuffia AG9500 aceita 50. Em Correções você vê o custo de cada opção.
- **O monitor aplica onde não deveria.** Falta definir a taxa fora da zona.
- **Alguns monitores não cortam a seção onde você espera.** É mais um motivo para testar parado.

- **O limite e a prescrição não coincidem.** Quase sempre é um sistema de coordenadas declarado errado, eixos invertidos ou um limite de outro talhão.
- **O mapa está em UTM ou em Gauss-Krüger.** Esses sistemas estão em metros e os monitores leem graus, por isso o app bloqueia. Em Correções, «Reprojetar para WGS84» passa para graus sem mudar a área nem a taxa. Enquanto estiver em metros, o que se mede no terreno fica sem verificar; a verificação é feita assim que você converte. Se o app não consegue converter esse sistema, ele avisa: exporte em WGS84 no programa onde você montou o mapa.
- **O mapa fica deslocado cerca de 100 m.** Pode ser o datum: um arquivo em Campo Inchauspe lido como WGS84. Peça o arquivo em WGS84, POSGAR 2007 ou SIRGAS 2000.
- **Há taxa sobre uma lagoa ou uma casa.** Carregue o limite com as exclusões e confira o aviso antes de aplicar.
- **O KML ou o GeoJSON não carrega.** Confira se tem polígonos (não só pontos ou linhas) e se as coordenadas estão em graus.

## Privacidade {#privacidad}

Tudo é processado no seu dispositivo. Não há contas, nem análise de uso, nem histórico. O relatório fica com você.

O que **fica guardado** aqui é só o que você escolheu para si: o idioma, o tema e os perfis de equipamento que tiver salvo. Nada mais.

Enquanto você tem um trabalho aberto, o app **anota em que etapa está** — o equipamento, a coluna, a unidade, os totais — para que passar para outro aplicativo não reinicie tudo. Isso é escrito só quando o app sai da tela e **é apagado assim que você volta**. Enquanto você o está usando não há nada escrito desse trabalho, e ao terminar também não fica nada.

**A sua prescrição nunca é guardada**, de forma alguma: nem o arquivo, nem o mapa, nem o limite, nem o registro, nem o seu nome. Por isso, se o celular fechou o app, ao voltar você tem o equipamento e os números onde estavam e escolhe o arquivo de novo.

## O que não faz {#limites}

Não define taxas, não aconselha e não calibra a máquina. Não substitui o seu agrônomo nem o teste parado. Um equipamento com selo «Documentado» não foi testado: trate o resultado como rascunho até verificá-lo.

Não verifica distâncias de segurança nem normas de aplicação. Só vê as exclusões que você carregou.

## Verifique o seu monitor {#verificar-monitor}

Se você testou, isso nos ajuda mais do que qualquer contribuição.

1. Faça o teste parado com o mapa de teste.
2. Tire uma foto ou uma captura da tela do monitor.
3. Anote a versão do firmware ou do app, e a data.
4. Envie com o modelo do repositório.

Não mostre nomes de talhões nem de clientes nas fotos. Com duas verificações independentes, o equipamento passa a Confirmado.

## Perguntas frequentes {#preguntas}

**Tem custo?** Não. Ele se sustenta com contribuições voluntárias.

**Funciona sem internet?** Sim. Instale pelo navegador e ele fica disponível sem conexão.

**Ele se atualiza sozinho se eu tiver instalado?** Sim, e você decide quando. Quando há uma versão nova, o app a baixa em segundo plano e avisa com uma faixa no alto. Você aperta «Atualizar» e ela entra na hora, mesmo sem sinal, porque já está baixada. Se não apertar, ela entra sozinha na próxima vez que você abrir o app do zero. Nunca trocamos o app no meio de um trabalho.

**Vocês guardam os meus mapas?** Não. Eles não saem do seu dispositivo.

**O meu monitor não está na lista?** Ainda não. Escreva para nós e o adicionamos.

## Glossário {#glosario}

- **Shapefile.** Formato de mapa formado por vários arquivos (.shp, .shx, .dbf, .prj) que viajam juntos.
- **Sistema de coordenadas.** A referência que localiza o mapa no terreno. Pedimos WGS84.
- **Multiparte.** Um único objeto formado por várias manchas separadas.
- **Taxa fora da zona.** O que o equipamento aplica onde o mapa não tem dado.
- **Balanço de produto.** Hectares por taxa, somados, para saber quanto você vai usar.
- **Incremento.** O menor degrau de taxa que o monitor consegue aplicar.
- **Vértice.** Cada ponto que forma a borda de um polígono.
- **Impressão digital.** Um código que identifica um arquivo. Se o arquivo muda, a impressão digital muda.
