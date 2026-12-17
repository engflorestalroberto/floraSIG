# 🌳 FloraSIG — Sistema SIG para Levantamento Florístico (Android + Desktop)

Solução completa e **100% offline-first** para coleta florística georreferenciada em campo no Android e elaboração automática de relatórios técnicos em **Word (`.docx`)** no Desktop.

---

## 📁 Estrutura do Projeto

```text
flora-sig/
├── mobile/                  # App Android (PWA Offline + pronto para gerar APK via Capacitor)
│   ├── index.html
│   ├── manifest.json
│   ├── sw.js                # Cache offline do app + cache de tiles de satélite/OSM
│   └── js/                  # IndexedDB, mapa Leaflet, carimbo de fotos, motor ZIP
├── desktop/                 # Aplicação Desktop Windows (abre direto no navegador!)
│   ├── index.html
│   └── js/                  # Leitor ZIP, mapa HD, gerador nativo de Word (.docx)
├── shared/                  # Núcleo compartilhado (UTM/SIRGAS2000, KML, Espécies, ZIP)
├── exemplo/
│   └── perimetro-exemplo.kml
├── capacitor.config.json    # Configuração para empacotar APK Android
├── package.json
├── .github/workflows/build-android-apk.yml   # Compilação automática do APK na nuvem
└── iniciar-servidor.ps1     # Servidor local 1-clique no Windows (sem instalar nada)
```

---

## ✨ Funcionalidades Implementadas

### 📱 App Android (`mobile/`)
- **Gestão por Projetos:** Projetos independentes salvos no celular (`IndexedDB`).
- **Perímetro KML sobre Mapa Base:** Importe `.kml` ou `.geojson` do projeto; exibe sobre **Satélite (Esri)** ou **OpenStreetMap**, com botão **"Baixar Mapa do Perímetro Offline"** antes de ir a campo.
- **Validação Espacial em Tempo Real (Dentro / Fora):** Verifica automaticamente (*Point-in-Polygon*) se a posição GPS ou a árvore coletada está **DENTRO** (verde) ou **FORA** (vermelho) do perímetro KML, informando a distância até a borda.
- **Coordenadas Lat/Long + UTM:** Conversão automática para **UTM (SIRGAS 2000 / WGS84)** + opção **"Marcar no Mapa"** quando o sinal GPS oscilar sob copa densa.
- **CAP com Múltiplos Fustes:** Adicione quantos fustes forem necessários (`+ Fuste`) com cálculo automático de DAP individual, **CAP equivalente**, **DAP equivalente** (`√ΣDAP²`) e **Área Basal (m²)**.
- **Identificação Botânica & Fitossanidade:** Busca rápida em ~90 espécies brasileiras (nome popular, científico e família), cadastro livre de novas espécies, altura (m), estado fitossanitário e observações.
- **Fotos com Carimbo Automático:** Grava na imagem o projeto, código da árvore, espécie, data/hora, UTM, Lat/Long, CAP/altura e selo **DENTRO / FORA DO PERÍMETRO**.
- **Exportação Offline em `.zip`:** Gera `FloraSIG_<Projeto>_<Data>.zip` contendo `projeto.json`, o KML original, `levantamento.kml`, `levantamento.geojson`, `levantamento.csv` e a pasta `fotos/` já carimbadas.

### 💻 Aplicação Desktop (`desktop/`)
- **Sem instalação:** Basta dar duplo clique em `desktop/index.html` (abre direto no Edge/Chrome).
- **Importa o `.zip`** por clique ou arrastar-e-soltar (inclui também um **Projeto de Demonstração** para testar imediatamente).
- **Revisão Completa:** Mapa interativo, tabela editável de indivíduos, filtros (Todos / Dentro / Fora), composição florística automática, distribuição fitossanitária e seleção das fotos que entram no relatório.
- **Relatório Word (`.docx`) Automático:** Gera arquivo `.docx` formatado em A4 contendo:
  1. Quadro de identificação do projeto e perímetro KML;
  2. Resumo quantitativo e dendrométrico;
  3. **Mapa cartográfico HD** com perímetro, grade UTM, norte, escala e pontos numerados;
  4. Tabela de composição florística por espécie (nomes científicos em itálico);
  5. Distribuição fitossanitária;
  6. Relação completa dos indivíduos coletados;
  7. **Anexo fotográfico** em grade de 2 colunas com legendas automáticas e bloco de assinatura.
- **Exportações extras:** Planilha Excel (`.csv` UTF-8), **KML** (Google Earth) e **GeoJSON** (QGIS).

---

## 🚀 Como Usar Agora

### 1. Testar o Desktop imediatamente (Windows)
1. Abra o arquivo `desktop/index.html` no Chrome ou Edge (ou execute `iniciar-servidor.ps1`).
2. Clique em **"✨ Carregar Projeto de Demonstração"** (ou importe um `.zip` do app mobile).
3. Clique em **"📄 Gerar Relatório Word (.docx)"** e abra o arquivo no Microsoft Word!

### 2. Instalar no Android como PWA (mais rápido — sem Android Studio)
> **Nota importante sobre GPS no Android:** O Chrome do Android exige **HTTPS** para liberar GPS e instalação de PWA na tela inicial.
1. Publique a pasta `mobile/` gratuitamente no **GitHub Pages**, **Netlify Drop** (arrastar a pasta `mobile/` em `app.netlify.com/drop`) ou **Cloudflare Pages**.
2. Abra o link `https://...` no Chrome do celular Android.
3. Toque no menu `⋮` → **"Instalar aplicativo"** (ou **"Adicionar à tela inicial"**).
4. Depois da primeira abertura, ele funciona **100% offline em campo**.

### 3. Gerar o arquivo `.apk` nativo (Capacitor)
- **Opção A — Na nuvem sem instalar nada (GitHub Actions):**
  1. Suba esta pasta `flora-sig` para um repositório no GitHub.
  2. Na aba **Actions**, execute o workflow **"Build Android APK (FloraSIG)"**.
  3. Baixe o artefato `FloraSIG-Android-APK` (`app-debug.apk`) e instale no Android.
- **Opção B — Localmente no Windows (com Node.js + Android Studio):**
  ```powershell
  npm install
  npm run android:init
  npm run android:open
  ```
  No Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
