# Prédios por perto (PWA)

Pasta estática, sem build. Precisa ser servida por HTTPS (exigência de localização e instalação).

## Publicar (GitHub Pages)
1. Crie um repositório e envie o conteúdo desta pasta na raiz.
2. Settings > Pages > Deploy from a branch > main / root.
3. Abra o endereço no celular e use "Adicionar à tela inicial".

## Chave do Google (opcional)
Ajustes (engrenagem) > cole a chave do Google Places (New). Restrinja por domínio e limite o gasto no console do Google.

## Ajustar links da OLX
Os parâmetros de filtro estão na função `searchLinks` em app.js (q, ps, pe, ss, se, ros).

## Atualizando o site já publicado
Substitua todos os arquivos do repositório (inclusive extras.js e sw.js). Depois abra o site, feche e abra de novo (o app instalado atualiza no segundo acesso).
