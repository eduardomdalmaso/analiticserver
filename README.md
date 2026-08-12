# 🎥 AnaliticServer: Sistema de Monitoramento e Visão Computacional em Tempo Real

O **AnaliticServer** é uma plataforma robusta de monitoramento inteligente que combina processamento de vídeo de baixa latência, inteligência artificial baseada no modelo open-vocabulary **YOLOE** e um dashboard web interativo para gerenciar câmeras, zonas de interesse (ROI) e alertas de segurança em tempo real.

---

## 🏗️ Arquitetura do Sistema

O sistema é dividido em componentes focados que se comunicam de forma assíncrona para garantir alta performance e escalabilidade:

```mermaid
graph TD
    Dashboard[Web Dashboard - React/TS] <-->|REST / WebSockets| Gateway[CV Gateway - FastAPI]
    Cameras[RTSP Streams] -->|FFmpeg Transcode| MediaMTX[MediaMTX - RTSP/WebRTC Server]
    MediaMTX -->|RTSP Stream| Gateway
    Gateway -->|Frames Feed| Worker[YOLOE Worker - FastAPI]
    Worker -->|Detections & Violations| Gateway
    Gateway -->|WebSocket Real-time Updates| Dashboard
```

1. **CV Gateway (`apps/cv-engine/main.py`):** Centralizador do sistema. Gerencia o cadastro de câmeras, centraliza o recebimento de alertas, gerencia a transcodificação de streams via FFmpeg e distribui eventos para o Dashboard.
2. **YOLOE Worker (`apps/cv-engine/yoloe_worker.py`):** O motor de inteligência artificial. Recebe frames em tempo real via WebSocket, executa detecções com o modelo **YOLOE** (com suporte a rastreamento de pessoas via *ByteTrack* e verificação de ROI) e detecta comportamentos de risco (como uso de celular em áreas restritas por tempo prolongado).
3. **MediaMTX (`apps/utilitarios/`):** Servidor de streaming RTSP e WebRTC de alta performance. Ele recebe feeds transcodificados e os redistribui com baixíssima latência para exibição direta no navegador do usuário.
4. **Web Dashboard (`apps/web-dashboard/`):** Interface frontend moderna desenvolvida com React, TypeScript e Vite. Permite gerenciar câmeras, desenhar e definir polígonos de Regiões de Interesse (ROI) e visualizar alertas e feeds de vídeo ao vivo.

---

## 🛠️ Tecnologias Utilizadas

* **Inteligência Artificial:** `ultralytics` (YOLOE/YOLO), `shapely` (cálculos geométricos de ROI e contenção), `opencv-python`.
* **Backend Gateway & Workers:** Python, FastAPI, Uvicorn, WebSockets, `httpx`, FFmpeg.
* **Frontend Dashboard:** React, TypeScript, Vite, Tailwind CSS / Vanilla CSS.
* **Servidor de Mídia:** MediaMTX (antigo rtsp-simple-server).

---

## ⚙️ Pré-requisitos

Para rodar todo o sistema localmente, certifique-se de possuir:
1. **Python 3.9+** instalado.
2. **Node.js** (versão LTS recente) e **npm** instalados.
3. **FFmpeg** e **FFprobe** instalados e configurados nas variáveis de ambiente (`PATH`) do sistema.

---

## 🚀 Como Executar o Projeto

Siga os passos abaixo na ordem recomendada para inicializar os serviços:

### 1. Iniciar o MediaMTX (Servidor de Streaming)
Navegue até a pasta `apps/utilitarios` e execute o MediaMTX:
* No Windows, execute o arquivo `mediamtx.exe` ou inicie o serviço configurado.

### 2. Configurar e Executar o Motor de Visão (CV Engine)
Navegue até `apps/cv-engine/`:

1. Instale as dependências Python necessárias:
   ```bash
   pip install -r requirements.txt
   ```
2. Inicialize e baixe os pesos padrão do modelo de IA executando o script de bootstrap:
   ```bash
   python bootstrap.py
   ```
3. Inicie o Gateway de Visão Computacional (Porta padrão: `8765`):
   ```bash
   python main.py
   ```
4. Inicie o Worker de Inferência YOLOE (Porta padrão: `8001`):
   ```bash
   python yoloe_worker.py
   ```

### 3. Iniciar o Dashboard Web
Navegue até `apps/web-dashboard/`:

1. Instale as dependências do Node.js:
   ```bash
   npm install
   ```
2. Inicie o servidor de desenvolvimento do Vite:
   ```bash
   npm run dev
   ```
3. Abra o navegador no endereço exibido no terminal (geralmente `http://localhost:5173`).

---

## 🛡️ Controle de Versão (Git & GitHub)

Este projeto já possui um arquivo `.gitignore` configurado na raiz para evitar que arquivos desnecessários sejam commitados. Isso inclui:
* Pesos e modelos de redes neurais gigantescos (como o arquivo `mobileclip2_b.ts` de 253 MB).
* Chaves privadas de criptografia e certificados SSL locais (`auto.key`).
* Binários compilados e arquivos compactados (`mediamtx.exe`, `.zip`).
* Pastas de dependências (`node_modules/`, `.venv/`, `__pycache__/`).
* Imagens dinâmicas geradas localmente por alertas de violações.
