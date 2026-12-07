---
lang: pt-BR
tipo: patch da guia (limite do talhão)
version: 0.2.2
aplica-a: content/guia/pt-BR.md
nota: Primeira tradução, pendente de revisão por falante nativo (P-17). Seção nova com id `limite-del-lote` (a 16ª), a inserir depois de `cargar-el-archivo`. Três ajustes em seções existentes. Os ids são iguais nos três idiomas. KMZ depende de P-28.
---

## SEÇÃO NOVA (inserir depois de `cargar-el-archivo`)

## Limite do talhão (opcional) {#limite-del-lote}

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

**Se o limite tem problemas.** Um limite com erros não bloqueia a prescrição. Você pode corrigi-lo e carregar de novo, ou seguir sem limite. Se seguir sem ele, fica anotado no registro e no topo do relatório.

**Se a prescrição sai do talhão.** Mostramos quantos hectares e quanto produto ficam de fora. Recortar no limite ou remover a taxa sobre uma exclusão muda hectares e taxas: você vê o antes e o depois com o custo e confirma. Nada é aplicado sozinho.

**O que fica no relatório.** Se você carregou, o resumo e os resultados. Se não, o relatório diz «Não carregado» e lista as verificações que não foram feitas.

**O que não faz.** Não desenha limites por você. Não verifica distâncias de segurança nem normas: só vê as exclusões que você carregou.

## AJUSTES EM SEÇÕES EXISTENTES

### `que-necesitas` (adicionar um item no fim da lista)

- Opcional: o limite do talhão, em shapefile, KML ou GeoJSON.

### `errores-frecuentes` (adicionar quatro itens)

- **O limite e a prescrição não coincidem.** Quase sempre é um sistema de coordenadas declarado errado, eixos invertidos ou um limite de outro talhão.
- **O mapa fica deslocado cerca de 100 m.** Pode ser o datum: um arquivo em Campo Inchauspe lido como WGS84. Peça o arquivo em WGS84 ou POSGAR 2007.
- **Há taxa sobre uma lagoa ou uma casa.** Carregue o limite com as exclusões e confira o aviso antes de aplicar.
- **O KML ou o GeoJSON não carrega.** Confira se tem polígonos (não só pontos ou linhas) e se as coordenadas estão em graus.

### `limites` (adicionar uma frase)

Não verifica distâncias de segurança nem normas de aplicação. Só vê as exclusões que você carregou.
