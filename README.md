# Piper + Obsidian Plugin TTS

Plugin de Text-to-Speech para Obsidian com suporte a Desktop (Windows) e Mobile (Android), usando o Piper TTS como motor de síntese de voz em português brasileiro.

## Dependências obrigatórias

### 1. Node.js
Necessário para rodar o servidor TTS local.
- Download: https://nodejs.org
- Versão mínima recomendada: 18

### 2. FFmpeg (contém o FFplay)
Necessário para reprodução de áudio no Desktop. O FFplay precisa estar no PATH do sistema.
- Download: https://ffmpeg.org/download.html
- Após instalar, verificar se está no PATH rodando `ffplay -version` no PowerShell
- Sem o FFplay, o áudio não funciona no Desktop — apenas no Mobile via servidor

## Como instalar

### 1. Descompactar o projeto
Descompactar o arquivo `piper+obsidian-plugin-tts.zip`.

### 2. Instalar o Piper
Mover a pasta `piper-tts` para `C:\`, ficando assim:
```powershell
C:\piper-tts\
```

### 3. Instalar o servidor
Mover a pasta `obsidian-plugin-tts` para `C:\` (ou para qualquer outro lugar de sua preferência), ficando assim:
```powershell
C:\obsidian-plugin-tts\
```

### 4. Instalar o plugin no Obsidian
Copiar os arquivos da pasta `plugin-files` para dentro do vault do Obsidian:
```powershell
[vault]/.obsidian/plugins/[nome-da-pasta-que-quiser]
```

### 5. Subir o servidor (necessário para uso no Mobile)
```powershell
node C:\obsidian-plugin-tts\servidor-tts.js
````

## Configurações do plugin

Após instalar, abrir as configurações do plugin no Obsidian e preencher:

- **IP do Servidor:** IP do PC Windows na rede Wi-Fi (necessário para o Mobile)
- **Caminho do Piper:** caminho completo para o `piper.exe` (padrão: `C:\piper-tts\piper.exe`)
- **Caminho do Modelo:** caminho completo para o arquivo `.onnx` (padrão: `C:\piper-tts\pt_BR-faber-medium.onnx`)

**O que NÃO deve ser alterado:** nenhum arquivo existente.